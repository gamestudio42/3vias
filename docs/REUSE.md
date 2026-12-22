# O que vem do BRasas e do Prestes

Peças copiadas de `C:\projetos\brasas` e `C:\projetos\prestes` (mesmo autor, só leitura). Código
AGPL-3.0-or-later. Registre aqui cada peça nova, com origem, data e licença.

| Peça | Origem | Data | Estado aqui |
| --- | --- | --- | --- |
| Kernel determinístico (RNG, hash, ruído, contagem) | `brasas/packages/kernel` (que veio de `prestes/packages/kernel`) | 2026-12-20 | copiado, nome do pacote trocado para `@tres-vias/kernel` |
| Padrões GameStudio42 | `brasas/.gs42/` | 2026-12-20 | copiados como estão |
| Licença | `brasas/LICENSE` (AGPL-3.0) | 2026-12-20 | copiada |
| Forma do projeto (configs, `env.ts`, `vite.config.ts`) | `brasas/` | 2026-12-20 | adaptada |
| Cana e capim (`apps/game/src/world/crops.ts`: cana, capim e funções `quad`, `stalk`, `leaf`) | `prestes/packages/view3d/src/plant-meshes.ts` (arte CC-BY-4.0, código AGPL-3.0) | 2026-12-21 | adaptada: folhas e caule mais largos, cor por parte, montada em ladrilhos |

Candidatos para depois, sem copiar ainda: o leitor de CHANGELOG do Prestes, o save no IndexedDB do
BRasas (`world-store.ts`, `save-game.ts`), os sons CC0 de ambiente.
