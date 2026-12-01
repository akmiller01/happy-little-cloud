import torch
import torch.nn.functional as F

_vgg = None
_lpips = None

RELU1_2 = 4
RELU2_2 = 9
RELU3_3 = 16
RELU4_3 = 23


def _get_vgg():
    global _vgg
    if _vgg is None:
        from torchvision import models

        _vgg = models.vgg16(weights=models.VGG16_Weights.DEFAULT).features
        _vgg.eval()
        for p in _vgg.parameters():
            p.requires_grad_(False)
    return _vgg


def _vgg_preprocess(x: torch.Tensor) -> torch.Tensor:
    x = (x + 1.0) / 2.0
    mean = torch.tensor([0.485, 0.456, 0.406], device=x.device, dtype=x.dtype).view(1, 3, 1, 1)
    std = torch.tensor([0.229, 0.224, 0.225], device=x.device, dtype=x.dtype).view(1, 3, 1, 1)
    return (x - mean) / std


VGG_DOWNSCALE = 0.5


def _vgg_output(x: torch.Tensor, ends):
    vgg = _get_vgg()
    if vgg[0].weight.device != x.device:
        vgg.to(x.device)
    if x.shape[2] * x.shape[3] > 0.25 ** 2 * (1280 * 800):
        x = F.interpolate(x, scale_factor=VGG_DOWNSCALE, mode='bilinear', align_corners=False)
    h = _vgg_preprocess(x)
    out = {}
    for i, layer in enumerate(vgg):
        h = layer(h)
        for end in ends:
            if i + 1 == end:
                out[end] = h
        if len(out) == len(ends):
            break
    return out


def _gram(x: torch.Tensor) -> torch.Tensor:
    b, c, h, w = x.shape
    x = x.reshape(b, c, h * w)
    return torch.bmm(x, x.transpose(1, 2)) / (c * h * w)


def style_loss(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    p_feats = _vgg_output(pred, [RELU1_2, RELU2_2, RELU3_3, RELU4_3])
    with torch.no_grad():
        t_feats = _vgg_output(target, [RELU1_2, RELU2_2, RELU3_3, RELU4_3])
    total = torch.zeros((), device=pred.device, dtype=torch.float32)
    for end, p_feat in p_feats.items():
        total = total + F.l1_loss(_gram(p_feat), _gram(t_feats[end]))
    return total / len(p_feats)


def content_loss(pred: torch.Tensor, target: torch.Tensor, structure_target: torch.Tensor | None = None) -> torch.Tensor:
    p_feats = _vgg_output(pred, [RELU2_2, RELU3_3])
    with torch.no_grad():
        t_feats = _vgg_output(target, [RELU2_2, RELU3_3])
    total = torch.zeros((), device=pred.device, dtype=torch.float32)
    for end, p_feat in p_feats.items():
        total = total + F.l1_loss(p_feat, t_feats[end])
    total = total / len(p_feats)
    if structure_target is not None:
        with torch.no_grad():
            t_structure = _vgg_output(structure_target, [RELU3_3])[RELU3_3]
        total = total + 0.5 * F.l1_loss(p_feats[RELU3_3], t_structure)
    return total


def texture_loss(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    # Encourages high-frequency structure (strokes, edges) rather than blur.
    # L1 between per-channel gradients, summed over RGB; on full-res 0..1 grid.
    def grads(t):
        # grayscale-ish magnitude per channel is enough; keep RGB gradient channels
        gx = t[:, :, :, 1:] - t[:, :, :, :-1]
        gy = t[:, :, 1:, :] - t[:, :, :-1, :]
        return gx, gy

    p_gx, p_gy = grads(pred)
    t_gx, t_gy = grads(target)
    return F.l1_loss(p_gx, t_gx) + F.l1_loss(p_gy, t_gy)


def _get_lpips():
    global _lpips
    if _lpips is None:
        import lpips

        _lpips = lpips.LPIPS(net='alex')
        _lpips.eval()
        for p in _lpips.parameters():
            p.requires_grad_(False)
    return _lpips


def lpips_loss(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    net = _get_lpips()
    if next(net.parameters()).device != pred.device:
        net.to(pred.device)
    return net(pred, target).mean()


def tv_loss(x: torch.Tensor) -> torch.Tensor:
    x = x.clamp(-1.0, 1.0)
    diff_x = (x[:, :, :, 1:] - x[:, :, :, :-1]).abs().mean()
    diff_y = (x[:, :, 1:, :] - x[:, :, :-1, :]).abs().mean()
    return diff_x + diff_y
