# Arquivos da voz do Cifra

Vão junto no instalador (pasta `resources/voz`). O modelo grande (`kokoro-v1.0.onnx`, 310 MB) **não** vai:
o app baixa uma vez, confere o SHA-256 e guarda na pasta de dados do app (`voz/`).

| Arquivo | O que é | Origem e licença |
|---|---|---|
| `espeak-ng.dll` + `espeak-ng-data/` (só português) | transforma texto em fonemas | eSpeak NG 1.52, GPL-3.0 (https://github.com/espeak-ng/espeak-ng) |
| `pm_santa.f32` | a voz "Santa" (masculina, pt-BR), 510 × 256 float32 | Kokoro-82M v1.0, Apache-2.0 (https://huggingface.co/hexgrad/Kokoro-82M) |
| `vocab.json` | fonema → número do modelo | kokoro-onnx (MIT) |
| modelo baixado `kokoro-v1.0.onnx` | gera o áudio (24 kHz) | Kokoro-82M v1.0, Apache-2.0; arquivo de https://github.com/thewh1teagle/kokoro-onnx |