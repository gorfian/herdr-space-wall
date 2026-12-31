"""Optional local CPU encoder. Fetching the pinned public files is always explicit."""

import hashlib
import os
import sys
from pathlib import Path

HOME = Path.home() / ".local" / "share" / "space-wall-recall"
MODEL = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
FILES = {
    "onnx/model_quint8_avx2.onnx": "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21",
    "tokenizer.json": "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
}


def verify(download=False):
    for key, digest in FILES.items():
        path = HOME / Path(key).name
        if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
            continue
        if not download:
            raise FileNotFoundError("Install optional model files first")
        import urllib.request

        url = "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/" + MODEL + "/" + key
        with urllib.request.urlopen(url, timeout=90) as stream:
            data = stream.read(32000000)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Unexpected model digest")
        HOME.mkdir(parents=True, exist_ok=True, mode=0o700)
        path.write_bytes(data)


class Encoder:
    def __init__(self):
        verify()
        os.environ["CUDA_VISIBLE_DEVICES"] = ""
        os.environ["TOKENIZERS_PARALLELISM"] = "false"
        os.environ["OPENBLAS_NUM_THREADS"] = "1"
        import numpy
        import onnxruntime as ort
        from tokenizers import Tokenizer

        self.np = numpy
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(HOME / "model_quint8_avx2.onnx"), opts, providers=["CPUExecutionProvider"]
        )
        self.tok = Tokenizer.from_file(str(HOME / "tokenizer.json"))
        self.tok.no_padding()
        self.tok.enable_truncation(max_length=256)

    def vector(self, text):
        np = self.np
        ids = np.array([self.tok.encode(text).ids], dtype=np.int64)
        out = self.session.run(
            None,
            {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)},
        )[0]
        v = out[0].mean(0)
        return v / max(float(np.linalg.norm(v)), 1e-10)


if __name__ == "__main__":
    if sys.argv[1:] != ["--download"]:
        sys.exit("Use --download to fetch the optional MiniLM model files.")
    verify(download=True)
    print("Verified MiniLM files.", HOME)
