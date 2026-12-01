import argparse
import random
from pathlib import Path

import torch
from PIL import Image, ImageDraw, ImageFont

import painternet
from dataset import PairsDataset


def to_range(x):
    return x * 2.0 - 1.0


def from_range(t):
    t = t.clamp(-1.0, 1.0)
    t = (t + 1.0) / 2.0
    arr = (t.clamp(0.0, 1.0).permute(1, 2, 0).cpu().numpy() * 255.0).astype('uint8')
    return arr


def montage(input_img, pred_img, target_img, label):
    w, h = input_img.size
    pad = 16
    label_h = 34
    canvas = Image.new('RGB', (w * 3 + pad * 4, h + label_h + pad * 2), (246, 244, 240))
    for i, img in enumerate([input_img, pred_img, target_img]):
        canvas.paste(img, (pad + i * (w + pad), label_h + pad))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    draw.text((pad, pad + 6), label, fill=(20, 20, 20), font=font)
    return canvas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--checkpoint', default='training/out/best.pt')
    ap.add_argument('--data-dir', default='.')
    ap.add_argument('--device', default='cuda:1')
    ap.add_argument('--count', type=int, default=6)
    ap.add_argument('--seed', type=int, default=1234)
    ap.add_argument('--out-dir', default=None)
    args = ap.parse_args()

    repo = Path(args.data_dir).resolve()
    ckpt_path = Path(args.checkpoint)
    if not ckpt_path.is_absolute():
        ckpt_path = repo / ckpt_path
    out_dir = Path(args.out_dir) if args.out_dir else repo / 'training' / 'out' / 'inference-samples'
    out_dir.mkdir(parents=True, exist_ok=True)

    device = torch.device(args.device)
    val_ds = PairsDataset(repo, 'val', 42, 0.2)
    train_ds = PairsDataset(repo, 'train', 42, 0.2)

    ckpt = torch.load(ckpt_path, map_location='cpu', weights_only=False)
    context_channels = ckpt.get('context_channels', 0)
    model = painternet.PainterNet(base_ch=ckpt.get('base_ch', 32),
                                  num_blocks=ckpt.get('num_blocks', 4),
                                  context_channels=context_channels)
    model.load_state_dict(ckpt['model'])
    model = model.to(device)
    model.eval()

    print(f'checkpoint: {ckpt_path}  epoch={ckpt.get("epoch")}  val_loss={ckpt.get("val_loss"):.4f}')
    print(f'train pairs: {len(train_ds)}  val pairs: {len(val_ds)}  device: {device}  context_channels: {context_channels}')

    rng = random.Random(args.seed)
    idxs = sorted(rng.sample(range(len(val_ds)), min(args.count, len(val_ds))))
    total_l1 = 0.0
    total_n = 0

    with torch.no_grad():
        for k, idx in enumerate(idxs):
            x, y, ctx = val_ds[idx]
            x = to_range(x.to(device).unsqueeze(0))
            y = to_range(y.to(device).unsqueeze(0))
            if context_channels:
                x = torch.cat([x, ctx.to(device).unsqueeze(0).expand(-1, -1, x.shape[2], x.shape[3])], dim=1)

            pred = model(x)
            l1 = torch.nn.functional.l1_loss(pred, y).item()
            total_l1 += l1
            total_n += 1

            src, dst, region, raw, cabin = val_ds.pairs[idx]
            in_img = Image.fromarray(from_range(x[0].cpu()))
            pred_img = Image.fromarray(from_range(pred[0].cpu()))
            tgt_img = Image.fromarray(from_range(y[0].cpu()))
            label = f'{raw}  ({region}, cabin={int(cabin)})'
            montage(in_img, pred_img, tgt_img, label).save(out_dir / f'{k:02d}-{raw}.png')
            pred_img.save(out_dir / f'{k:02d}-{raw}-inference.png')
            print(f'  [{k+1}/{len(idxs)}] {label}  L1={l1:.4f}')

    print(f'mean L1 over {total_n} samples: {total_l1 / max(1, total_n):.4f}')
    print(f'montages saved to: {out_dir}')


if __name__ == '__main__':
    main()
