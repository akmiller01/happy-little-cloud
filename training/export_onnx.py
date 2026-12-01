import argparse
from pathlib import Path

import numpy as np
import torch

import painternet


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('checkpoint')
    ap.add_argument('--out', required=True)
    ap.add_argument('--width', type=int, default=1280)
    ap.add_argument('--height', type=int, default=800)
    ap.add_argument('--opset', type=int, default=17)
    args = ap.parse_args()

    ckpt = torch.load(args.checkpoint, map_location='cpu', weights_only=False)
    context_channels = ckpt.get('context_channels', 0)
    base_ch = ckpt.get('base_ch', 32)
    num_blocks = ckpt.get('num_blocks', 4)
    model = painternet.PainterNet(base_ch=base_ch, num_blocks=num_blocks, context_channels=context_channels)
    model.load_state_dict(ckpt['model'])
    model.eval()

    dummy = torch.zeros(1, 3 + context_channels, args.height, args.width)
    with torch.no_grad():
        pytorch_out = model(dummy)

    torch.onnx.export(
        model,
        dummy,
        args.out,
        input_names=['pixel_values'],
        output_names=['output_image'],
        dynamic_axes=None,
        opset_version=args.opset,
        do_constant_folding=True,
    )

    import onnx

    onnx.checker.check_model(args.out)

    import onnxruntime as ort

    sess = ort.InferenceSession(args.out, providers=['CPUExecutionProvider'])
    ort_out = sess.run(['output_image'], {'pixel_values': dummy.numpy()})[0]
    diff = float(np.abs(ort_out - pytorch_out.numpy()).max())
    print(f'onnx exported: {args.out}')
    print(f'parity vs PyTorch: max abs diff = {diff:.6f} (target ~1e-4 or less)')


if __name__ == '__main__':
    main()
