"""Gera a paisagem verde da abertura (campo ondulado, luz rasante) e o fundo
desfocado da cena do celular. Imagem 100% procedural: nenhuma foto de terceiros.
Uso: python3 recursos/paisagem.py  (precisa de numpy, scipy e pillow)"""
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

W, H = 4800, 2700
rng = np.random.default_rng(7)
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
u = x / W - 0.5
v = y / H
hor = -0.18                                  # linha do horizonte (acima do quadro)
z = 1.0 / (v - hor)                          # profundidade
X = u * z * 1.9
Z = z * 2.4

def campo(X, Z, n, f0, seed):
    r = np.random.default_rng(seed)
    h = np.zeros_like(X)
    for i in range(n):
        ang = r.uniform(-0.9, 0.9) + (0.5 if i % 2 else -0.4)
        f = f0 * (1.35 ** i) * r.uniform(0.8, 1.2)
        ph = r.uniform(0, 6.28)
        amp = 1.0 / (1.25 ** i)
        h += amp * np.sin((X * np.cos(ang) + Z * np.sin(ang)) * f + ph + 0.6 * np.sin(Z * f * 0.37 + ph))
    return h

h = campo(X, Z, 7, 0.55, 3)
gy, gx = np.gradient(h)
luz = (-gx * 0.55 - gy * 1.0)
luz = gaussian_filter(luz, 6)
luz = luz / luz.std()
# faixas largas de luz e sombra em diagonal (colinas suaves em primeiro plano)
d = u * 0.62 + v * 1.0
faixas = np.sin(d * 9.5 + 1.2 * np.sin(u * 3.1 + 0.7) + 0.5) + 0.55 * np.sin(d * 17.0 - u * 4.0 + 2.1 * np.sin(v * 2.3))
luz = luz * (0.35 + 0.65 * np.clip(1 - v, 0, 1)) + faixas * (0.55 + 0.6 * v)
luz = (luz - np.percentile(luz, 2)) / (np.percentile(luz, 98) - np.percentile(luz, 2))
luz = np.clip(luz, 0, 1) ** 1.15

# textura de grama: ruído fino esticado, mais forte perto da câmera
g1 = gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), (2.2, 0.8))
g2 = gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), (7, 2.5))
grama = (g1 / g1.std()) * 0.55 + (g2 / g2.std()) * 0.45
perto = np.clip((v - 0.15) / 0.85, 0, 1) ** 1.3
luz = np.clip(luz + grama * (0.035 + 0.075 * perto), 0, 1)

# rampa de cor: sombra verde-floresta -> verde vivo -> verde-limão na luz
pts = np.array([0.0, 0.28, 0.55, 0.8, 1.0])
cores = np.array([[10, 58, 30], [22, 104, 38], [74, 160, 36], [150, 208, 52], [214, 240, 120]], dtype=np.float32)
img = np.stack([np.interp(luz, pts, cores[:, c]) for c in range(3)], axis=-1)

# névoa clara ao fundo e leve vinheta
nevoa = np.clip(1 - v / 0.42, 0, 1)[..., None] ** 1.6
img = img * (1 - 0.72 * nevoa) + np.array([226, 244, 214], dtype=np.float32) * 0.72 * nevoa
vin = 1 - 0.28 * ((u * 1.7) ** 2 + ((v - 0.5) * 1.5) ** 2)[..., None]
img = np.clip(img * vin, 0, 255).astype(np.uint8)
Image.fromarray(img).save("public/paisagem.jpg", quality=90)

# fundo da cena do celular: a mesma paisagem ao entardecer, desfocada (profundidade de campo)
p = img.astype(np.float32)
p = gaussian_filter(p, (38, 38, 0))
quente = np.array([255, 196, 120], dtype=np.float32)
sol = np.exp(-(((u - 0.22) * 1.5) ** 2 + ((v - 0.18) * 2.2) ** 2) * 5.5)[..., None]
p = p * (0.62 + 0.25 * (1 - v[..., None])) + quente * sol * 0.85
p = np.clip(p, 0, 255).astype(np.uint8)
Image.fromarray(p).resize((2400, 1350), Image.LANCZOS).save("public/paisagem-desfocada.jpg", quality=88)
print("ok")
