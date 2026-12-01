import argparse
import json
import os
import random
import sys
import time
from pathlib import Path

import torch
import torch.distributed as dist
import torch.nn as nn
from torch.utils.data import DataLoader, DistributedSampler
from PIL import Image

import painternet
import losses
from dataset import PairsDataset, CONTEXT_CHANNELS

W_PIX = 2.0
W_FEAT = 1.0
W_STYLE = 5.0
W_TV = 1e-4
W_GRAD = 3.0
W_LPIPS = 2.0
LR = 3e-4
WEIGHT_DECAY = 1e-4
IMG_H, IMG_W = 800, 1280


def to_range(x):
    return x * 2.0 - 1.0


def _raw_model(model):
    return model.module if hasattr(model, 'module') else model


def setup_distributed():
    if 'RANK' in os.environ and 'WORLD_SIZE' in os.environ:
        backend = 'nccl' if torch.cuda.is_available() else 'gloo'
        dist.init_process_group(backend=backend)
        rank = int(os.environ['RANK'])
        local_rank = int(os.environ['LOCAL_RANK'])
        world = int(os.environ['WORLD_SIZE'])
        if torch.cuda.is_available():
            torch.cuda.set_device(local_rank)
            device = torch.device(f'cuda:{local_rank}')
        else:
            device = torch.device('cpu')
        return rank, local_rank, world, device
    return 0, 0, 1, None


def save_checkpoint(path, epoch, model, optimizer, val_loss, best_val, context_channels):
    raw = _raw_model(model)
    torch.save(
        {
            'epoch': epoch,
            'model': {k: v.cpu() for k, v in raw.state_dict().items()},
            'optimizer': optimizer.state_dict(),
            'val_loss': val_loss,
            'best_val': best_val,
            'context_channels': context_channels,
            'base_ch': raw._base_ch,
            'num_blocks': raw._num_blocks,
        },
        path,
    )


def load_checkpoint(path, model, optimizer):
    ckpt = torch.load(path, map_location='cpu', weights_only=False)
    _raw_model(model).load_state_dict(ckpt['model'])
    if optimizer is not None and ckpt.get('optimizer'):
        optimizer.load_state_dict(ckpt['optimizer'])
    return ckpt


def compute_losses(pred, y, x, context_channels,
                   w_pix=W_PIX, w_feat=W_FEAT, w_style=W_STYLE, w_tv=W_TV, w_grad=W_GRAD,
                   w_lpips=W_LPIPS):
    l_pix = nn.functional.l1_loss(pred, y)
    l_style = losses.style_loss(pred, y)
    l_content = losses.content_loss(pred, y, x if not context_channels else x[:, :3])
    l_tv = losses.tv_loss(pred)
    l_grad = losses.texture_loss(pred, y)
    l_lpips = losses.lpips_loss(pred, y)
    return (w_pix * l_pix + w_feat * l_content + w_style * l_style
            + w_tv * l_tv + w_grad * l_grad + w_lpips * l_lpips)


def validate(model, loader, device, context_channels, limit=None,
             w_pix=W_PIX, w_feat=W_FEAT, w_style=W_STYLE, w_tv=W_TV, w_grad=W_GRAD,
             w_lpips=W_LPIPS):
    model.eval()
    tot_loss = 0.0
    tot_n = 0
    samples = []
    with torch.no_grad():
        for i, (x, y, ctx) in enumerate(loader):
            if limit and i >= limit:
                break
            x = to_range(x.to(device))
            y = to_range(y.to(device))
            if context_channels:
                x = torch.cat([x, ctx.to(device).expand(-1, -1, x.shape[2], x.shape[3])], dim=1)
            pred = model(x)
            loss = compute_losses(pred, y, x, context_channels,
                                  w_pix, w_feat, w_style, w_tv, w_grad, w_lpips)
            n = x.shape[0]
            tot_loss += loss.item() * n
            tot_n += n
            if len(samples) < 2 and n >= 1:
                samples.append((x[0, :3] if context_channels else x[0], pred[0], y[0]))
    return tot_loss / max(1, tot_n), samples


def save_sample(out_dir, epoch, i, x, pred, y):
    def to_uint8(t):
        t = (t.clamp(-1.0, 1.0) + 1.0) / 2.0
        t = t.clamp(0.0, 1.0)
        arr = (t.permute(1, 2, 0).cpu().numpy() * 255.0).astype('uint8')
        return Image.fromarray(arr)

    out_dir.mkdir(parents=True, exist_ok=True)
    to_uint8(x).save(out_dir / f'epoch{epoch:03d}-in-{i}.png')
    to_uint8(pred).save(out_dir / f'epoch{epoch:03d}-pred-{i}.png')
    to_uint8(y).save(out_dir / f'epoch{epoch:03d}-tgt-{i}.png')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data-dir', default='.')
    ap.add_argument('--out-dir', default=None)
    ap.add_argument('--epochs', type=int, default=40)
    ap.add_argument('--batch-size', type=int, default=8)
    ap.add_argument('--lr', type=float, default=LR)
    ap.add_argument('--val-fraction', type=float, default=0.2)
    ap.add_argument('--seed', type=int, default=42)
    ap.add_argument('--base-ch', type=int, default=32, help='encoder channel base size')
    ap.add_argument('--context-channels', type=int, default=0,
                    help='0 = baseline (no context), -1 = full 17-channel context, or a custom count')
    ap.add_argument('--w-pix', type=float, default=W_PIX, help='weight of full-res L1 loss')
    ap.add_argument('--w-feat', type=float, default=W_FEAT, help='weight of VGG content loss')
    ap.add_argument('--w-style', type=float, default=W_STYLE, help='weight of VGG Gram style loss')
    ap.add_argument('--w-tv', type=float, default=W_TV, help='weight of total-variation loss')
    ap.add_argument('--w-grad', type=float, default=W_GRAD, help='weight of high-frequency gradient/texture loss')
    ap.add_argument('--w-lpips', type=float, default=W_LPIPS, help='weight of LPIPS perceptual loss')
    ap.add_argument('--resume', default=None)
    ap.add_argument('--device', default='auto')
    ap.add_argument('--limit', type=int, default=None, help='max batches per epoch per rank')
    ap.add_argument('--num-workers', type=int, default=0)
    ap.add_argument('--val-limit', type=int, default=None, help='max val batches per eval')
    args = ap.parse_args()

    rank, local_rank, world, ddp_device = setup_distributed()
    distributed = world > 1 or dist.is_initialized()

    repo = Path(args.data_dir).resolve()
    out_dir = Path(args.out_dir).resolve() if args.out_dir else repo / 'training' / 'out'
    if rank == 0:
        out_dir.mkdir(parents=True, exist_ok=True)
    if distributed:
        dist.barrier()

    if ddp_device is not None:
        device = ddp_device
    elif args.device == 'cpu':
        device = torch.device('cpu')
    elif args.device == 'auto':
        device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    else:
        device = torch.device(args.device)

    train_ds = PairsDataset(repo, 'train', args.seed, args.val_fraction)
    val_ds = PairsDataset(repo, 'val', args.seed, args.val_fraction)
    if distributed:
        sampler = DistributedSampler(train_ds, num_replicas=world, rank=rank, shuffle=True, seed=args.seed)
        train_loader = DataLoader(train_ds, batch_size=args.batch_size, sampler=sampler,
                                 shuffle=False, num_workers=args.num_workers)
    else:
        sampler = None
        train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True,
                                 num_workers=args.num_workers, drop_last=False)

    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False,
                           num_workers=args.num_workers)

    if rank == 0:
        print(f'train pairs: {len(train_ds)}  val pairs: {len(val_ds)}  device: {device}  world: {world}')
        if len(train_ds) == 0:
            print('no trainable pairs found — is training/out populated by the paint batch?', file=sys.stderr)
            if distributed:
                dist.destroy_process_group()
            sys.exit(1)

    if args.context_channels == -1:
        context_channels = CONTEXT_CHANNELS
    else:
        context_channels = max(0, args.context_channels)

    torch.manual_seed(args.seed)
    model = painternet.PainterNet(base_ch=args.base_ch, context_channels=context_channels)
    model = model.to(device)
    if distributed:
        for p in model.parameters():
            dist.broadcast(p.data, src=0)
        model = torch.nn.parallel.DistributedDataParallel(
            model, device_ids=[local_rank] if torch.cuda.is_available() else None
        )
    if rank == 0:
        print(f'model params: {painternet.count_params(_raw_model(model)):,}  context_channels: {context_channels}')

    optimizer = torch.optim.AdamW(_raw_model(model).parameters(), lr=args.lr, weight_decay=WEIGHT_DECAY)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs, eta_min=1e-5)

    start_epoch = 1
    best_val = float('inf')
    if args.resume:
        ckpt = load_checkpoint(args.resume, model, optimizer)
        start_epoch = ckpt.get('epoch', 0) + 1
        best_val = ckpt.get('best_val', float('inf'))
        if rank == 0:
            print(f'resumed from {args.resume} (epoch {ckpt.get("epoch", 0)}, best val {best_val:.4f})')

    random.seed(args.seed)
    w_pix, w_feat, w_style, w_tv, w_grad, w_lpips = (
        args.w_pix, args.w_feat, args.w_style, args.w_tv, args.w_grad, args.w_lpips)

    for epoch in range(start_epoch, args.epochs + 1):
        if sampler is not None:
            sampler.set_epoch(epoch)

        model.train()
        tot_loss = 0.0
        tot_n = 0
        t0 = time.time()
        i = 0
        for x, y, ctx in train_loader:
            i += 1
            if args.limit and i > args.limit:
                break
            x = to_range(x.to(device))
            y = to_range(y.to(device))
            if context_channels:
                x = torch.cat([x, ctx.to(device).expand(-1, -1, x.shape[2], x.shape[3])], dim=1)
            pred = model(x)
            loss = compute_losses(pred, y, x, context_channels,
                                  w_pix, w_feat, w_style, w_tv, w_grad, w_lpips)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            n = x.shape[0]
            tot_loss += loss.item() * n
            tot_n += n

        if distributed:
            t = torch.tensor([tot_loss, tot_n], device=device, dtype=torch.float64)
            dist.all_reduce(t, op=dist.ReduceOp.SUM)
            train_loss = (t[0] / t[1]).item() if t[1] > 0 else 0.0
        else:
            train_loss = tot_loss / max(1, tot_n)

        val_loss, samples = validate(model, val_loader, device, context_channels, args.val_limit,
                                    w_pix, w_feat, w_style, w_tv, w_grad, w_lpips)
        scheduler.step()
        if rank == 0:
            print(f'epoch {epoch:02d}/{args.epochs}  train={train_loss:.4f}  val={val_loss:.4f}  lr={scheduler.get_last_lr()[0]:.2e}  ({time.time() - t0:.1f}s)')

        if distributed:
            dist.barrier()

        if rank == 0:
            is_best = val_loss < best_val
            if is_best:
                best_val = val_loss
            save_checkpoint(out_dir / 'latest.pt', epoch, model, optimizer, val_loss, best_val, context_channels)
            if is_best:
                save_checkpoint(out_dir / 'best.pt', epoch, model, optimizer, val_loss, best_val, context_channels)
            for i, (x, pred, y) in enumerate(samples):
                save_sample(out_dir / 'samples', epoch, i, x, pred, y)

    if rank == 0:
        print(f'done. best val: {best_val:.4f} -> {out_dir / "best.pt"}')

    if distributed:
        dist.barrier()
        dist.destroy_process_group()


if __name__ == '__main__':
    main()
