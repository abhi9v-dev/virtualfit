/* Writes kaggle-test.ipynb and colab-test.ipynb, the free GPU test of FASHN VTON v1.5 on the VirtualFit model.
   Run: node pipeline/tryon/build-notebook.mjs */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const md = (s) => ({ cell_type: 'markdown', metadata: {}, source: s.trim().split('\n').map((l, i, a) => l + (i < a.length - 1 ? '\n' : '')) });
const code = (s) => ({ cell_type: 'code', metadata: {}, execution_count: null, outputs: [], source: s.trim().split('\n').map((l, i, a) => l + (i < a.length - 1 ? '\n' : '')) });

const STUB = `"""Stand-in for fashn-human-parser, whose weights are under NVIDIA's non-commercial SegFormer licence.
VirtualFit runs FASHN VTON segmentation-free with flat-lay garments, where the parser's output is never used,
so this returns an empty map and those weights are never downloaded."""
import numpy as np
from PIL import Image

IDS_TO_LABELS = {0: "background", 1: "face", 2: "hair", 3: "top", 4: "dress", 5: "skirt", 6: "pants", 7: "belt", 8: "bag",
                 9: "hat", 10: "scarf", 11: "glasses", 12: "arms", 13: "hands", 14: "legs", 15: "feet", 16: "torso", 17: "jewelry"}
LABELS_TO_IDS = {v: k for k, v in IDS_TO_LABELS.items()}
FASHN_LABELS_TO_IDS = LABELS_TO_IDS
CATEGORY_TO_BODY_COVERAGE = {"tops": "upper", "bottoms": "lower", "one-pieces": "full"}
BODY_COVERAGE_TO_LABELS = {"upper": ["top", "dress", "scarf"], "lower": ["skirt", "pants", "belt"],
                           "full": ["top", "dress", "scarf", "skirt", "pants", "belt"]}
BODY_COVERAGE_TO_FASHN_LABELS = BODY_COVERAGE_TO_LABELS
IDENTITY_LABELS = ["face", "hair", "jewelry", "bag", "glasses", "hat"]


class FashnHumanParser:
    calls = 0

    def __init__(self, *args, **kwargs):
        pass

    def predict(self, image, return_logits=False):
        FashnHumanParser.calls += 1
        arr = np.asarray(image.convert("RGB")) if isinstance(image, Image.Image) else np.asarray(image)
        return np.zeros(arr.shape[:2], dtype=np.int64)
`;

const KAGGLE_INTRO = `
# VirtualFit: FASHN VTON v1.5 test on a free Kaggle GPU

Puts the nine Offcut pieces on the VirtualFit model and saves the pictures, the time each took and the GPU memory used.

**Before you run it**
1. Add the dataset: in the right-hand panel, under *Input*, choose *Upload* and upload \`vf-tryon-test.zip\`.
2. Settings: *Accelerator* set to **GPU T4 x2** (or P100), and *Internet* **on**.
3. Then choose *Run all*. The first run downloads about 2 GB of weights and takes a few minutes.

When it finishes, download \`vf-tryon-results.zip\` from the *Output* panel and give it to Claude.
`;

const COLAB_INTRO = `
# VirtualFit: FASHN VTON v1.5 test on a free Colab GPU

Puts the nine Offcut pieces on the VirtualFit model and saves the pictures, the time each took and the GPU memory used.

**Before you run it**
1. *Runtime* menu, *Change runtime type*, choose **T4 GPU**, then *Save*.
2. Choose *Runtime*, *Run all*. Step 0 asks you to pick \`vf-tryon-test.zip\` from your computer.
3. The first run downloads about 2 GB of weights and takes a few minutes.

When it finishes, your browser downloads \`vf-tryon-results.zip\`. Give its path to Claude.
`;

const LICENCE = `
**Licences.** FASHN VTON v1.5 code and weights are Apache-2.0, and DWPose and YOLOX are Apache-2.0. FASHN's human parser carries NVIDIA's non-commercial SegFormer licence. It is replaced by a stand-in here and never downloaded. That works because in segmentation-free mode with flat-lay garments, FASHN's code doesn't use the parser's output.
`;

const UPLOAD_COLAB = `
import zipfile, io
from google.colab import files
up = files.upload()  # pick vf-tryon-test.zip
name = next(iter(up))
zipfile.ZipFile(io.BytesIO(up[name])).extractall("/content/input/vf-tryon-test")
print("Unpacked", name)
`;

const build = (t) => [
  md((t.colab ? COLAB_INTRO : KAGGLE_INTRO) + LICENCE),
  ...(t.colab ? [md(`## 0. Upload the test pictures`), code(UPLOAD_COLAB)] : []),
  code(`!nvidia-smi --query-gpu=name,memory.total --format=csv`),
  md(`## 1. Install FASHN VTON, without its human parser`),
  code(`
# --no-deps keeps pip from pulling in fashn-human-parser; the other dependencies are listed by hand
!pip install -q --no-deps "git+https://github.com/fashn-AI/fashn-vton-1.5.git"
!pip install -q safetensors huggingface_hub einops onnxruntime-gpu
`),
  code(`
import os, sys, importlib.util
STUB_DIR = "${t.work}/stub"
os.makedirs(f"{STUB_DIR}/fashn_human_parser", exist_ok=True)
with open(f"{STUB_DIR}/fashn_human_parser/__init__.py", "w") as f:
    f.write(${JSON.stringify(STUB)})
sys.path.insert(0, STUB_DIR)
spec = importlib.util.find_spec("fashn_human_parser")
assert spec.origin.startswith(STUB_DIR), f"The real human parser is installed at {spec.origin}: uninstall it first"
print("Human parser: stand-in at", spec.origin)
`),
  md(`## 2. Download the weights (Apache-2.0)`),
  code(`
from huggingface_hub import hf_hub_download
W = "${t.work}/weights"
hf_hub_download("fashn-ai/fashn-vton-1.5", "model.safetensors", local_dir=W)
for f in ["yolox_l.onnx", "dw-ll_ucoco_384.onnx"]:
    hf_hub_download("fashn-ai/DWPose", f, local_dir=f"{W}/dwpose")
!ls -la {W} {W}/dwpose
`),
  md(`## 3. Load the pipeline`),
  code(`
import torch, time, json, glob
from importlib.metadata import version
from fashn_vton import TryOnPipeline
from fashn_human_parser import FashnHumanParser

# A T4 (compute 7.5) reports bf16 as supported, but only by emulation, which made
# each piece take about 400 s. FASHN picks bf16 when is_bf16_supported() is True,
# so below compute 8.0 (Ampere) report False and FASHN runs in fp32.
if torch.cuda.is_available() and torch.cuda.get_device_capability(0)[0] < 8:
    torch.cuda.is_bf16_supported = lambda *a, **k: False

pipe = TryOnPipeline(weights_dir=W)
assert isinstance(pipe.hp_model, FashnHumanParser), "The pipeline is not using the stand-in parser"
gpu = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
env = {"gpu": gpu, "torch": torch.__version__, "fashn_vton": version("fashn-vton") if importlib.util.find_spec("fashn_vton") else None,
       "dtype": str(pipe.inference_dtype)}
print(env)
`),
  md(`## 4. Dress him in each piece`),
  code(`
from PIL import Image
found = glob.glob("${t.input}/**/manifest.json", recursive=True)
assert found, "${t.colab ? 'Upload vf-tryon-test.zip first (step 0)' : 'Add the vf-tryon-test dataset first (step 1 above)'}"
DATA = os.path.dirname(found[0])
jobs = json.load(open(found[0]))
OUT = "${t.work}/vf-tryon-results"
os.makedirs(OUT, exist_ok=True)

results = []
for job in jobs:
    # the stand-in parser is only safe with these two settings: the parser's output is unused
    assert job["photo"] == "flat-lay"
    person = Image.open(f"{DATA}/{job['person']}").convert("RGB")
    garment = Image.open(f"{DATA}/{job['garment']}").convert("RGB")
    name = os.path.splitext(os.path.basename(job["garment"]))[0]
    if torch.cuda.is_available():
        torch.cuda.synchronize(); torch.cuda.reset_peak_memory_stats()
    t0 = time.time()
    try:
        out = pipe(person_image=person, garment_image=garment, category=job["category"], garment_photo_type="flat-lay",
                   segmentation_free=True, num_timesteps=30, seed=42)
        if torch.cuda.is_available(): torch.cuda.synchronize()
        img = out.images[0]
        img.save(f"{OUT}/{name}.png")
        results.append({"piece": name, "seconds": round(time.time() - t0, 1), "peak_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2) if torch.cuda.is_available() else None, "size": img.size})
    except Exception as e:
        results.append({"piece": name, "error": f"{type(e).__name__}: {e}"})
    print(results[-1])
`),
  md(`## 5. A contact sheet, and the results to download`),
  code(`
import shutil
ok = [r for r in results if "error" not in r]
th = 432
sheet = Image.new("RGB", (900, max(1, len(ok)) * th), "white")
for i, r in enumerate(ok):
    job = next(j for j in jobs if os.path.basename(j["garment"]).startswith(r["piece"] + "."))
    for c, im in enumerate([Image.open(f"{DATA}/{job['person']}"), Image.open(f"{DATA}/{job['garment']}"), Image.open(f"{OUT}/{r['piece']}.png")]):
        im = im.convert("RGB"); im.thumbnail((296, th - 4)); sheet.paste(im, (c * 300 + 2, i * th + 2))
sheet.save(f"{OUT}/sheet.jpg", quality=88)
json.dump({"env": env, "parser_calls": FashnHumanParser.calls, "results": results}, open(f"{OUT}/results.json", "w"), indent=1)
shutil.make_archive("${t.work}/vf-tryon-results", "zip", OUT)${t.colab ? '\nfrom google.colab import files\nfiles.download("' + t.work + '/vf-tryon-results.zip")' : ''}
print(json.dumps({"env": env, "results": results}, indent=1))
display(sheet.resize((sheet.width // 2, sheet.height // 2)))
`),
];

const meta = (t) => ({ kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' }, ...(t.colab ? { accelerator: 'GPU', colab: { gpuType: 'T4', provenance: [] } } : {}) });
const here = dirname(fileURLToPath(import.meta.url));
for (const t of [
  { file: 'kaggle-test.ipynb', work: '/kaggle/working', input: '/kaggle/input' },
  { file: 'colab-test.ipynb', work: '/content', input: '/content/input', colab: true },
]) {
  const nb = { cells: build(t), metadata: meta(t), nbformat: 4, nbformat_minor: 5 };
  writeFileSync(join(here, t.file), JSON.stringify(nb, null, 1) + '\n');
  console.log(t.file, 'written');
}

