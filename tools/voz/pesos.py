"""Transforma a rede MDX-Net (ONNX) no arquivo que o motor.c lê: models/voz2.bin.

  python3 pesos.py UVR_MDXNET_3_9662.onnx ../../models/voz2.bin   (precisa de: pip install onnx numpy)

Fonte: Ultimate Vocal Remover (ver models/LICENCA.txt).
Formato: [quantos bytes][quantos floats][pesos em 8 bits][floats: escala, bias e batch norm].
As camadas entram na ordem em que a rede as usa, que é a ordem do setup() no motor.c.
"""
import sys
import numpy as np
import onnx
from onnx import numpy_helper

graph = onnx.load(sys.argv[1]).graph
get = {t.name: numpy_helper.to_array(t).astype(np.float32) for t in graph.initializer}
small, floats = [], []


def dense(w):                                   # w = [saída][resto]
    flat = w.reshape(len(w), -1)
    scale = np.maximum(np.abs(flat).max(1), 1e-12) / 127
    small.append(np.round(flat / scale[:, None]).astype(np.int8).ravel())
    floats.append(scale)


for node in graph.node:
    use = [get.get(name) for name in node.input]
    if node.op_type == 'Conv':
        w = use[1]
        if w.shape[2] == 2:                     # passo 2: [saída][canto do 2x2][entrada]
            w = w.reshape(*w.shape[:2], 4).transpose(0, 2, 1)
        dense(w)
        floats.append(use[2])
    elif node.op_type == 'ConvTranspose':       # [canto do 2x2 e saída][entrada]; o bias entra no batch norm
        w = use[1]
        dense(w.reshape(*w.shape[:2], 4).transpose(2, 1, 0).reshape(-1, w.shape[0]))
        bias = use[2]
    elif node.op_type == 'MatMul':
        dense(use[1].T)
        bias = 0
    elif node.op_type == 'BatchNormalization':
        eps = next((a.f for a in node.attribute if a.name == 'epsilon'), 1e-5)
        gain = use[1] / np.sqrt(use[4] + eps)
        floats.extend([gain, use[2] + (bias - use[3]) * gain])

small, floats = np.concatenate(small), np.concatenate(floats).astype('<f4')
with open(sys.argv[2], 'wb') as f:
    f.write(np.array([len(small), len(floats)], '<u4').tobytes() + small.tobytes() + b'\0' * (-len(small) % 4) + floats.tobytes())
print(len(small), 'pesos,', len(floats), 'floats')
