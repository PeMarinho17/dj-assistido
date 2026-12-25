"""Transforma a rede Spleeter (ONNX) no arquivo que o motor.c lê: models/voz.bin.

  python3 pesos.py vocals.fp16.onnx ../../models/voz.bin      (precisa de: pip install onnx numpy)

Fonte: Spleeter 2 stems, Deezer (licença MIT, ver models/LICENCA.txt), convertida
pelo projeto sherpa-onnx (release "source-separation-models"). Só a rede da VOZ.
Formato: [bytes dos pesos em 8 bits][floats: escala, bias e batch norm de cada camada].
"""
import sys
import numpy as np
import onnx
from onnx import numpy_helper

EPS = 1e-3
graph = onnx.load(sys.argv[1]).graph
get = {t.name: numpy_helper.to_array(t).astype(np.float32) for t in graph.initializer}
small, floats = [], []


def layer(conv, bias, norm, stats, transposed):
    w = get[f'{conv}.weight']
    if transposed:
        w = w.transpose(1, 0, 2, 3)          # [saída][entrada][5][5]
    scale = np.abs(w).max(axis=(1, 2, 3)) / 127
    small.append(np.round(w / scale[:, None, None, None]).astype(np.int8).ravel())
    gain = get[f'{norm}.weight'] / np.sqrt(get[f'{stats}.running_var'] + EPS)
    shift = get[f'{norm}.bias'] - get[f'{stats}.running_mean'] * gain
    floats.extend([scale, get[f'{conv}.bias'], gain, shift])


for i in range(5):
    name = str(i) if i else ''
    layer(f'conv{name}', None, f'bn{name}', f'bn{name}', False)
# A última descida não tem batch norm: escala 1, soma 0.
get['one.weight'] = np.ones(512, np.float32); get['one.bias'] = np.zeros(512, np.float32)
get['one.running_var'] = np.full(512, 1 - EPS, np.float32); get['one.running_mean'] = np.zeros(512, np.float32)
layer('conv5', None, 'one', 'one', False)
shared = {5: 'bn4', 6: 'bn3', 7: 'bn2', 8: 'bn1', 9: 'bn', 10: 'bn10'}   # médias repetidas no arquivo
for i in range(1, 7):
    layer(f'up{i}', None, f'bn{i + 4}', shared[i + 4], True)
floats.extend([get['up7.weight'].ravel(), get['up7.bias']])

small, floats = np.concatenate(small), np.concatenate(floats).astype('<f4')
with open(sys.argv[2], 'wb') as f:
    f.write(np.array([len(small), len(floats)], '<u4').tobytes() + small.tobytes() + b'\0' * (-len(small) % 4) + floats.tobytes())
print(len(small), 'pesos,', len(floats), 'floats')
