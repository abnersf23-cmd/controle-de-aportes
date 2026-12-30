# Reconhecimento de fala do Cifra ("pedir com voz")

Vão junto no instalador (pasta `resources/ouvir`). O modelo (`vosk-model-small-pt-0.3.zip`, 31 MB) **não** vai:
o app baixa uma vez, confere o SHA-256 e abre na pasta de dados do app (`ouvir/modelo`).

| Arquivo | O que é | Origem e licença |
|---|---|---|
| `libvosk.dll` | motor de reconhecimento (Vosk 0.3.45, Kaldi) | Alpha Cephei, Apache-2.0 (https://github.com/alphacep/vosk-api) |
| `libstdc++-6.dll`, `libgcc_s_seh-1.dll`, `libwinpthread-1.dll` | bibliotecas de apoio do compilador (vêm no pacote oficial do Vosk) | GCC Runtime Library Exception / MinGW-w64 |
| modelo baixado `vosk-model-small-pt-0.3` | português, 16 kHz | Alpha Cephei, Apache-2.0 (https://alphacephei.com/vosk/models) |