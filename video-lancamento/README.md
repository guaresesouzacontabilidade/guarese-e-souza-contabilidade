# Vídeo de lançamento — Catarinense Tech

Vídeo institucional do portal (33 s, 60 quadros por segundo), feito em código com
[Remotion](https://www.remotion.dev) (React + TypeScript + SVG). É um projeto
**independente**: não importa nem altera nada do portal.

## Como ver e editar

```bash
cd video-lancamento
npm install
npm run dev          # abre a pré-visualização com controles (play, pausa, linha do tempo)
```

## Como gerar os arquivos MP4

```bash
npm run render            # horizontal 3840 × 2160 (4K), 60 fps  → out/catarinense-tech-4k.mp4
npm run render:1080       # horizontal 1920 × 1080, 60 fps       → out/catarinense-tech-1080p.mp4
npm run render:vertical   # vertical 1080 × 1920 (Reels), 60 fps → out/catarinense-tech-vertical.mp4
```

## Onde mexer

| O quê | Arquivo |
|---|---|
| Nome, bordão, endereço, cores e tempo de cada cena | `src/tema.ts` |
| Cenas 1 a 3: paisagem, logo em luz, construção, ícone | `src/cenas/AtoMarca.tsx` |
| Cena 4: paleta de cores | `src/cenas/Paleta.tsx` |
| Cena 5: tipografia e mosaico | `src/cenas/Tipografia.tsx` |
| Cena 6: funcionalidades e frases | `src/cenas/Funcionalidades.tsx` |
| Cena 7: celular | `src/cenas/Mobilidade.tsx` |
| Cena 8: mosaico de produto | `src/cenas/Mosaico.tsx` |
| Cena 9: encerramento | `src/cenas/Encerramento.tsx` |
| Ordem das cenas e trilha | `src/Filme.tsx` |

As duas composições (16:9 e 9:16) usam as mesmas cenas; cada uma se ajusta ao formato.

## Recursos (pasta `public/`)

- `marca/` — símbolo e ícone oficiais, copiados de `portal/public/marca`.
- `telas/` — capturas das telas reais do portal, tiradas no **ambiente de demonstração**
  (empresas fictícias, marcadas com "DEMO"). Nenhum dado de cliente aparece no vídeo.
- `paisagem.jpg` e `paisagem-desfocada.jpg` — imagens geradas por código
  (`recursos/paisagem.py`), sem fotos de terceiros.
- `trilha.wav` — trilha original sintetizada por código (`recursos/trilha.py`),
  sem amostras de terceiros.

Para refazer a paisagem e a trilha: `npm run recursos` (precisa de Python com numpy, scipy e pillow).

## Licença do Remotion

O Remotion é gratuito para pessoas e empresas de até 3 funcionários; acima disso
exige licença paga (https://remotion.pro/license).
