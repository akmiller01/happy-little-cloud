import torch
import torch.nn as nn


class ResBlock(nn.Module):
    def __init__(self, channels: int):
        super().__init__()
        self.block = nn.Sequential(
            nn.Conv2d(channels, channels, kernel_size=3, padding=1, bias=False),
            nn.InstanceNorm2d(channels, affine=True),
            nn.ReLU(inplace=True),
            nn.Conv2d(channels, channels, kernel_size=3, padding=1, bias=False),
            nn.InstanceNorm2d(channels, affine=True),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x + self.block(x)


class PainterNet(nn.Module):
    def __init__(self, base_ch: int = 32, num_blocks: int = 4, context_channels: int = 0):
        super().__init__()
        self._base_ch = base_ch
        self._num_blocks = num_blocks
        c1, c2, c3 = base_ch, base_ch * 2, base_ch * 4
        self.enc = nn.Sequential(
            nn.Conv2d(3 + context_channels, c1, kernel_size=9, padding=4, bias=False),
            nn.InstanceNorm2d(c1, affine=True),
            nn.ReLU(inplace=True),
            nn.Conv2d(c1, c2, kernel_size=3, stride=2, padding=1, bias=False),
            nn.InstanceNorm2d(c2, affine=True),
            nn.ReLU(inplace=True),
            nn.Conv2d(c2, c3, kernel_size=3, stride=2, padding=1, bias=False),
            nn.InstanceNorm2d(c3, affine=True),
            nn.ReLU(inplace=True),
        )
        self.res = nn.Sequential(*[ResBlock(c3) for _ in range(num_blocks)])
        self.dec = nn.Sequential(
            nn.Upsample(scale_factor=2, mode='bilinear', align_corners=False),
            nn.Conv2d(c3, c2, kernel_size=3, padding=1, bias=False),
            nn.InstanceNorm2d(c2, affine=True),
            nn.ReLU(inplace=True),
            nn.Upsample(scale_factor=2, mode='bilinear', align_corners=False),
            nn.Conv2d(c2, c1, kernel_size=3, padding=1, bias=False),
            nn.InstanceNorm2d(c1, affine=True),
            nn.ReLU(inplace=True),
            nn.Conv2d(c1, 3, kernel_size=9, padding=4),
            nn.Tanh(),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.dec(self.res(self.enc(x)))


def count_params(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters())
