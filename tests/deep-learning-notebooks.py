"""Validate the published notebook templates, optionally execute reduced CPU smoke runs.

Run from repository root. --runtime installs nothing itself except the notebooks'
own missing-module setup; CI provisions the CPU dependencies in advance.
The full GPT-2 GPU training, Drive consent, and open-ended learner solutions are
intentionally not automated in this CPU test.
"""
import ast
import hashlib
import json
import math
import os
import pathlib
import random
import re
import sys
import tempfile

ROOT=pathlib.Path(__file__).resolve().parents[1]/"deep-learning-foundations"/"notebooks"
paths=sorted(ROOT.glob("*.ipynb"))
assert len(paths)==10

def lines(cell):
    return "".join(cell["source"])

def python_code(cell):
    # Jupyter display magic is unnecessary in a headless test.
    return "\n".join(x for x in lines(cell).splitlines() if not x.startswith(("%","!")))

for p in paths:
    nb=json.loads(p.read_text())
    assert nb["nbformat"]==4 and len(nb["cells"])>=5
    assert len({c["id"] for c in nb["cells"]})==len(nb["cells"])
    code=[python_code(c) for c in nb["cells"] if c["cell_type"]=="code"]
    asts=[ast.parse(s,filename=p.name) for s in code]
    imports=set()
    for tree in asts:
        for n in ast.walk(tree):
            if isinstance(n,ast.Import): imports.update(k.name.split(".")[0] for k in n.names)
            elif isinstance(n,ast.ImportFrom) and n.module: imports.add(n.module.split(".")[0])
    # Nonstandard imports must be mentioned by the explicit setup.
    setup=code[0]
    for name in imports-sys.stdlib_module_names:
        assert name=="google" and "USE_DRIVE" in setup or repr(name) in setup or '"'+name+'"' in setup, (p.name,name)
    assert "Fresh runtime setup" in setup
    if p.name.startswith(("03","04","05","06","07","08")):
        assert "DATA_BLOB_SHA1" in setup and "data_valid" in setup
        assert "Pinned dataset checksum mismatch" in setup
        assert "DATA_PATH" in "".join(code)
    if p.name.startswith("10"):
        assert "DATASET_REV" in setup and "cuda.is_available()" in setup
    print("PASS structure, code syntax and explicit dependencies:",p.name)

# Run exact scalar Value and MLP definitions (no Torch dependency).
for p in paths[:2]:
    env={"math":math,"random":random}
    nodes=[]
    for c in json.loads(p.read_text())["cells"]:
        if c["cell_type"]=="code":
            nodes.extend(n for n in ast.parse(python_code(c)).body if isinstance(n,ast.ClassDef))
    exec(compile(ast.Module(body=nodes,type_ignores=[]),p.name,"exec"),env)
    Value=env["Value"]; x=Value(2.);y=Value(-3.)
    z=(x*x+x*y).tanh();z.backward()
    d=1-math.tanh(-2)**2
    assert abs(x.grad-d)<1e-10 and abs(y.grad-2*d)<1e-10
    if "MLP" in env:
        random.seed(1); model=env["MLP"](3,[4,4,1])
        xs=[[2.,3.,-1.],[3.,-1.,.5],[.5,1.,1.],[1.,1.,-1.]];ys=[1.,-1.,-1.,1.]
        loss=lambda:sum((model(x)-y)**2 for x,y in zip(xs,ys))
        before=loss().data
        for _ in range(100):
            l=loss()
            for v in model.parameters():v.grad=0
            l.backward()
            for v in model.parameters():v.data-=.05*v.grad
        assert loss().data < before*.25
    print("PASS actual scalar gradients and model:",p.name)

# Check the data checksum helper with exact source bytes if provided locally.
for p,envvar in [(paths[2],"LEARN_NAMES_FIXTURE"),(paths[7],"LEARN_SHAKESPEARE_FIXTURE")]:
    local=os.environ.get(envvar)
    if local:
        setup=next(python_code(c) for c in json.loads(p.read_text())["cells"] if c["cell_type"]=="code")
        tree=ast.parse(setup); chosen=[n for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id in {"DATA_SIZE","DATA_BLOB_SHA1"} for t in n.targets) or isinstance(n,ast.FunctionDef) and n.name=="data_valid"]
        env={"hashlib":hashlib};exec(compile(ast.Module(body=chosen,type_ignores=[]),p.name,"exec"),env)
        blob=pathlib.Path(local).read_bytes()
        assert env["data_valid"](blob) and not env["data_valid"](blob[:-1]) and not env["data_valid"](blob[:-1]+bytes([blob[-1]^1]))
        print("PASS pinned data bytes and checksum corruption controls:",p.name)

if "--runtime" not in sys.argv:
    print("SKIP runtime smoke: use --runtime on a machine with CPU PyTorch and dependencies.")
    sys.exit(0)

import torch
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from IPython.display import display
torch.set_num_threads(2)
os.environ["TOKENIZERS_PARALLELISM"]="false"
# Execute all code cells through the actual lecture definitions and setup. A
# reduced CPU run only changes training iteration counts and the Day 8 model
# size, not the original cell order or implementations. The learner's TODO
# cells are comments/starter class definitions and do not contain answers.
with tempfile.TemporaryDirectory() as temp:
    old=os.getcwd();os.chdir(temp)
    try:
        for p in paths[:-1]:
            env={"__name__":"__main__","display":display}
            nb=json.loads(p.read_text())
            for i,c in enumerate(nb["cells"]):
                if c["cell_type"]!="code":continue
                txt=python_code(c)
                if "TRAINING_STEPS=20000" in txt: txt=txt.replace("TRAINING_STEPS=20000","TRAINING_STEPS=1000")
                txt=txt.replace("BIGRAM_TRAIN_STEPS = 100","BIGRAM_TRAIN_STEPS = 3")
                if p.name.startswith("08"):
                    txt=txt.replace("batch_size = 16","batch_size = 2").replace("block_size = 128","block_size = 32").replace("n_embd = 192","n_embd = 48").replace("n_layer = 4","n_layer = 2").replace("max_iters = 100","max_iters = 3").replace("eval_iters = 20","eval_iters = 2").replace("max_new_tokens=500","max_new_tokens=20")
                try:exec(compile(txt,f"{p.name}:cell-{i}","exec"),env)
                except Exception as exc:raise AssertionError(f"{p.name}: code cell {i} failed") from exc
                plt.close("all")
            print("PASS reduced CPU notebook smoke:",p.name)
    finally:os.chdir(old)
# Same GPT-2 classes: use a tiny config for CPU forward/backward, then use
# meta tensors to check the real parameter count without allocating 124M weights.
cap=json.loads(paths[-1].read_text())
model_cell=next(c for c in cap["cells"] if c["cell_type"]=="code" and "class GPT(nn.Module)" in lines(c))
env={"__name__":"__main__"};exec(compile(python_code(model_cell),paths[-1].name,"exec"),env)
GPT,GPTConfig=env["GPT"],env["GPTConfig"]
tiny=GPT(GPTConfig(block_size=16,vocab_size=32,n_layer=2,n_head=2,n_embd=16))
x=torch.randint(0,32,(2,8));y=torch.randint(0,32,(2,8))
logits,loss=tiny(x,y);assert logits.shape==(2,8,32) and torch.isfinite(loss)
loss.backward();assert any(p.grad is not None and torch.isfinite(p.grad).all() for p in tiny.parameters())
with torch.device("meta"):
    large=GPT(GPTConfig(block_size=1024,vocab_size=50257,n_layer=12,n_head=12,n_embd=768))
assert 123_000_000<=sum(p.numel() for p in large.parameters())<126_000_000
print("PASS GPT-2 exact parameter count, reduced CPU forward/backward.")
