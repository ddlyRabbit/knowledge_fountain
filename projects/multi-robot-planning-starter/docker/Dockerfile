# Course container for the Multi-robot planning course.
# One image with the C++ toolchain, the C++ lab code built at pinned commits,
# and the Python stack for the MAPF and MARL labs. LSMART (the capstone
# simulator) is a separate pinned image; see compose.yaml.
# Published as ghcr.io/ddlyrabbit/multi-robot-planning by .github/workflows/image.yml;
# compose.yaml builds it from this file if that download fails.
ARG BASE_IMAGE=ubuntu:22.04
FROM ${BASE_IMAGE}

ARG DEBIAN_FRONTEND=noninteractive
# CPU-only PyTorch wheels keep the image small. Override with
# --build-arg TORCH_INDEX=https://pypi.org/simple if that host is blocked.
ARG TORCH_INDEX=https://download.pytorch.org/whl/cpu

# Pinned commits of the lab code (checked on 21 Dec 2026).
ARG LACAM3_SHA=1c3ecf8ade40298f16047544634e9c0c1cf3b93c
ARG LIBMRP_SHA=4c75fa20c435c440d8b6bd6dc81668ddc7296ba0
ARG RVO2_SHA=a53db8c30fe7acffdea226e513df255610f31473
ARG STARTKIT_SHA=9bc75d9dd9883de049294ab2981bf325bbe19d49
ARG MARLEX_SHA=4f97b9f2b8f8376368971b4ef1180e352e73912d

RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential cmake git ca-certificates curl pkg-config \
      libboost-program-options-dev libboost-system-dev libboost-filesystem-dev \
      libboost-log-dev libyaml-cpp-dev libeigen3-dev \
      python3 python3-dev python3-venv python3-pip pybind11-dev \
      ffmpeg nano less \
 && rm -rf /var/lib/apt/lists/*

# fetch <repo> <sha> <dir>: shallow checkout of one commit, with submodules.
RUN printf '%s\n' '#!/bin/sh' 'set -e' \
      'mkdir -p "$3" && cd "$3" && git init -q && git remote add origin "https://github.com/$1.git"' \
      'git fetch -q --depth 1 origin "$2" && git checkout -q FETCH_HEAD' \
      'git submodule update -q --init --recursive --depth 1' > /usr/local/bin/fetch \
 && chmod +x /usr/local/bin/fetch

# Python 3.10 environment for every Python lab. It also provides a recent
# CMake, because RVO2 needs CMake 3.26 and Ubuntu 22.04 ships 3.22.
ENV VIRTUAL_ENV=/opt/venv PATH=/opt/venv/bin:$PATH
RUN python3 -m venv /opt/venv && pip install --no-cache-dir -U pip wheel "cmake>=3.26,<4"

WORKDIR /opt/mrp
RUN fetch Kei18/lacam3 $LACAM3_SHA lacam3 \
 && cmake -S lacam3 -B lacam3/build -DCMAKE_BUILD_TYPE=Release \
 && make -C lacam3/build -j"$(nproc)" main && chmod -R a+rwX lacam3
RUN fetch whoenig/libMultiRobotPlanning $LIBMRP_SHA libMultiRobotPlanning \
 && cmake -S libMultiRobotPlanning -B libMultiRobotPlanning/build -DCMAKE_BUILD_TYPE=Release \
 && make -C libMultiRobotPlanning/build -j"$(nproc)" a_star sipp cbs ecbs cbs_ta ecbs_ta assignment mapf_prioritized_sipp \
 && chmod -R a+rwX libMultiRobotPlanning
RUN fetch snape/RVO2 $RVO2_SHA RVO2 \
 && cmake -S RVO2 -B RVO2/build -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF \
 && make -C RVO2/build -j"$(nproc)" && chmod -R a+rwX RVO2
RUN fetch MAPF-Competition/Start-Kit $STARTKIT_SHA Start-Kit \
 && cmake -S Start-Kit -B Start-Kit/build -DCMAKE_BUILD_TYPE=Release \
 && make -C Start-Kit/build -j"$(nproc)" lifelong && chmod -R a+rwX Start-Kit
RUN fetch marl-book/marl-book-exercises $MARLEX_SHA marl-book-exercises && chmod -R a+rwX marl-book-exercises

COPY requirements.txt /opt/mrp/requirements.txt
RUN pip install --no-cache-dir --extra-index-url "$TORCH_INDEX" -r /opt/mrp/requirements.txt \
 && pip install --no-cache-dir --no-deps -e /opt/mrp/marl-book-exercises/marl-book-codebase \
 && chmod -R a+rwX /opt/venv

# Short names for the lab binaries.
RUN ln -s /opt/mrp/lacam3/build/main /usr/local/bin/lacam3 \
 && for b in a_star sipp cbs ecbs cbs_ta ecbs_ta assignment mapf_prioritized_sipp; do \
      ln -s /opt/mrp/libMultiRobotPlanning/build/$b /usr/local/bin/mrp-$b; done \
 && ln -s /opt/mrp/Start-Kit/build/lifelong /usr/local/bin/lorr-lifelong

# compose.yaml runs the container as your own user id (from .env), so files
# you write in the project folder stay yours. Any user id can use the tools.
RUN mkdir -p /home/learner && chmod a+rwx /opt/mrp /home/learner
ENV HOME=/home/learner
ENV MRP_HOME=/opt/mrp PYTHONDONTWRITEBYTECODE=1 MPLBACKEND=Agg
WORKDIR /work
CMD ["sleep", "infinity"]
