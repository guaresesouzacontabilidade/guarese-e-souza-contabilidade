"""Trilha original do vídeo (sintetizada, sem amostras de terceiros): base
atmosférica, pulso grave, arpejo leve e efeitos nas trocas de cena.
Uso: python3 recursos/trilha.py  (precisa de numpy e scipy)"""
import numpy as np
from scipy.signal import butter, lfilter
from scipy.io import wavfile

SR, DUR = 48000, 33.0
n = int(SR * DUR)
t = np.arange(n) / SR
rng = np.random.default_rng(11)
L = np.zeros(n); R = np.zeros(n)

def nota(m): return 440.0 * 2 ** ((m - 69) / 12)
def passa(x, f, tipo="low", ordem=2):
    b, a = butter(ordem, f / (SR / 2), tipo); return lfilter(b, a, x)
def env(ini, dur, atq=0.02, sol=0.3):
    e = np.zeros(n); i0 = int(ini * SR); i1 = min(n, int((ini + dur) * SR))
    k = np.arange(i1 - i0) / SR
    e[i0:i1] = np.minimum(1, k / atq) * np.minimum(1, (dur - k) / sol)
    return np.clip(e, 0, 1)

# acordes (4 s cada no começo; 3 s depois): Ré menor 9 → Si bemol → Fá → Dó
acordes = [(0, 4, [50, 57, 60, 64, 65]), (4, 3, [46, 53, 57, 62, 65]), (7, 3, [53, 57, 60, 64, 67]), (10, 3, [48, 55, 59, 62, 64]),
           (13, 3, [50, 57, 60, 64, 65]), (16, 3, [46, 53, 57, 62, 65]), (19, 3, [53, 57, 60, 64, 67]), (22, 4, [48, 55, 59, 62, 64]),
           (26, 4, [46, 53, 57, 62, 65]), (30, 3, [50, 57, 62, 65, 69])]
for ini, dur, notas in acordes:
    e = env(ini, dur + 0.6, atq=0.7, sol=1.2)
    for j, m in enumerate(notas):
        f = nota(m)
        o = sum(np.sin(2 * np.pi * f * (1 + d) * t + ph) for d, ph in [(-0.003, 0.0), (0.0, 1.0), (0.004, 2.0)])
        o += 0.35 * np.sign(np.sin(2 * np.pi * f * 2 * t)) * 0.2
        o = passa(o, 1400 + 500 * np.sin(j)) * e * 0.045
        pan = 0.5 + 0.35 * np.sin(j * 1.7)
        L += o * (1 - pan); R += o * pan
    # grave
    g = np.sin(2 * np.pi * nota(notas[0] - 12) * t) * env(ini, dur, atq=0.05, sol=0.8) * 0.16
    L += g; R += g

# pulso (a partir da paleta) e arpejo (a partir das funcionalidades)
bpm = 120.0; passo = 60 / bpm
for k in np.arange(10.0, 30.0, passo):
    i0 = int(k * SR); m = int(0.35 * SR); kk = np.arange(m) / SR
    b = np.sin(2 * np.pi * (48 + 70 * np.exp(-kk * 28)) * kk) * np.exp(-kk * 9) * 0.34
    L[i0:i0 + m] += b[: n - i0]; R[i0:i0 + m] += b[: n - i0]
arp = [62, 65, 69, 72, 69, 65, 64, 60]
for q, k in enumerate(np.arange(13.0, 30.0, passo / 2)):
    ac = [a for a in acordes if a[0] <= k < a[0] + a[1]][0][2]
    m_ = ac[(q * 3) % len(ac)] + 12 + (12 if q % 4 == 3 else 0)
    i0 = int(k * SR); m = int(0.5 * SR); kk = np.arange(m) / SR
    forca = 0.05 if k < 16 else 0.085
    p = (np.sin(2 * np.pi * nota(m_) * kk) + 0.4 * np.sin(2 * np.pi * nota(m_) * 2 * kk)) * np.exp(-kk * 7) * forca
    pan = 0.5 + 0.4 * np.sin(q * 0.9)
    fim = min(n, i0 + m)
    L[i0:fim] += p[: fim - i0] * (1 - pan); R[i0:fim] += p[: fim - i0] * pan
    j0 = i0 + int(passo * 0.75 * SR); fim2 = min(n, j0 + m)      # eco
    if j0 < n: L[j0:fim2] += p[: fim2 - j0] * pan * 0.35; R[j0:fim2] += p[: fim2 - j0] * (1 - pan) * 0.35

# efeitos nas trocas de cena: sopro (ruído filtrado) antes e impacto grave no corte
ruido = rng.standard_normal(n)
for c in [4, 7, 10, 13, 16, 22, 26, 30]:
    sobe = np.clip((t - (c - 0.9)) / 0.9, 0, 1) ** 2.2 * (t < c) + np.exp(-(t - c) * 5) * (t >= c)
    s = passa(passa(ruido, 5200), 700, "high") * sobe * 0.07
    L += s * (0.6 + 0.4 * np.sin(t * 3)); R += s * (0.6 - 0.4 * np.sin(t * 3))
    i0 = int(c * SR); m = int(1.1 * SR); kk = np.arange(m) / SR
    imp = np.sin(2 * np.pi * (38 + 60 * np.exp(-kk * 16)) * kk) * np.exp(-kk * 3.6) * 0.42
    fim = min(n, i0 + m); L[i0:fim] += imp[: fim - i0]; R[i0:fim] += imp[: fim - i0]

# brilho quando a logo é desenhada (1,6 a 3,6 s) e na assinatura final
for ini, base in [(1.6, 81), (2.3, 84), (3.0, 88), (30.4, 81), (30.9, 86), (31.4, 93)]:
    i0 = int(ini * SR); m = int(1.8 * SR); kk = np.arange(m) / SR
    s = (np.sin(2 * np.pi * nota(base) * kk) + 0.5 * np.sin(2 * np.pi * nota(base + 7) * kk)) * np.exp(-kk * 2.6) * np.minimum(1, kk / 0.02) * 0.045
    fim = min(n, i0 + m); L[i0:fim] += s[: fim - i0] * 0.7; R[i0:fim] += s[: fim - i0]

geral = np.minimum(1, t / 0.8) * np.clip((DUR - t) / 2.2, 0, 1)
x = np.stack([L, R], axis=1) * geral[:, None]
x = np.tanh(x * 1.5) / np.max(np.abs(np.tanh(x * 1.5))) * 0.86
wavfile.write("public/trilha.wav", SR, (x * 32767).astype(np.int16))
print("ok")
