import random
from pathlib import Path

import numpy as np
from PIL import Image
import torch
from torch.utils.data import Dataset

TIME_ORDER = ['dawn', 'morning', 'midday', 'sunset', 'night']
COND_ORDER = ['clear', 'overcast', 'fog', 'rain', 'snow']
REGION_ORDER = ['coastal', 'desert', 'forest', 'highlands', 'mountains', 'plains']
C_TIME = len(TIME_ORDER)
C_COND = len(COND_ORDER)
C_REGION = len(REGION_ORDER)
CONTEXT_CHANNELS = C_TIME + C_COND + C_REGION + 1


def parse_stem(stem: str):
    if stem.endswith('-cabin'):
        return stem[: -len('-cabin')], 1.0
    if stem.endswith('-nocabin'):
        return stem[: -len('-nocabin')], 0.0
    raise ValueError(f'unexpected suffix in {stem}')


def discover_pairs(root: Path) -> list:
    pairs = []
    renditions = root / 'renditions'
    painted = root / 'painted'
    if not renditions.is_dir() or not painted.is_dir():
        return pairs
    for region_dir in sorted(renditions.iterdir()):
        if not region_dir.is_dir():
            continue
        region = region_dir.name
        if region not in REGION_ORDER:
            continue
        out_dir = painted / region
        if not out_dir.is_dir():
            continue
        for img in sorted(region_dir.glob('*.png')):
            try:
                raw, cabin = parse_stem(img.stem)
            except ValueError:
                continue
            time_cond = raw.split('-')
            if len(time_cond) < 2 or time_cond[0] not in TIME_ORDER or time_cond[1] not in COND_ORDER:
                continue
            target = out_dir / f'{raw}-painted.png'
            if target.exists():
                pairs.append((img, target, region, raw, cabin))
    return pairs


def context_vector(raw: str, region: str, cabin: float):
    time, cond = raw.split('-', 1)
    ctx = torch.zeros(CONTEXT_CHANNELS)
    if time in TIME_ORDER:
        ctx[TIME_ORDER.index(time)] = 1.0
    if cond in COND_ORDER:
        ctx[C_TIME + COND_ORDER.index(cond)] = 1.0
    if region in REGION_ORDER:
        ctx[C_TIME + C_COND + REGION_ORDER.index(region)] = 1.0
    ctx[C_TIME + C_COND + C_REGION] = cabin
    return ctx.view(CONTEXT_CHANNELS, 1, 1)


def _to_chw_float(img: Image.Image) -> torch.Tensor:
    arr = np.asarray(img.convert('RGB'), dtype=np.float32) / 255.0
    return torch.from_numpy(arr).permute(2, 0, 1).contiguous()


class PairsDataset(Dataset):
    def __init__(self, root: Path, split: str, seed: int, val_fraction: float = 0.2):
        pairs = discover_pairs(root)
        rng = random.Random(seed)
        rng.shuffle(pairs)
        n_val = max(1, int(len(pairs) * val_fraction)) if pairs else 0
        self.val_start = len(pairs) - n_val
        self.pairs = pairs[: self.val_start] if split == 'train' else pairs[self.val_start:]
        self.flip = split == 'train'

    def __len__(self):
        return len(self.pairs)

    def __getitem__(self, idx):
        src, dst, region, raw, cabin = self.pairs[idx]
        in_img = Image.open(src).convert('RGB')
        tgt_img = Image.open(dst).convert('RGB')
        if self.flip and random.random() < 0.5:
            in_img = in_img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            tgt_img = tgt_img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        ctx = context_vector(raw, region, cabin)
        return _to_chw_float(in_img), _to_chw_float(tgt_img), ctx
