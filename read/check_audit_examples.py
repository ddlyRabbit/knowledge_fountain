#!/usr/bin/env python3
"""Regression-test the revised lesson examples directly from canonical Markdown."""
import pathlib
import re
import subprocess
import tempfile

SRC = pathlib.Path(__file__).resolve().parent / "source"

def snippet(stem):
    return re.search(r"```cpp\n(.*?)```", (SRC / f"{stem}.md").read_text(), re.S)[1]

def compile_run(src, name, directory):
    path = pathlib.Path(directory) / f"{name}.cpp"
    path.write_text(src)
    out = path.with_suffix("")
    subprocess.run(["g++", "-std=c++20", "-Wall", "-Wextra", "-Wpedantic", "-Werror", str(path), "-o", str(out)], check=True)
    return subprocess.check_output([str(out)], text=True)

with tempfile.TemporaryDirectory() as tmp:
    grid = snippet("10-grid-traversal")
    result = compile_run(grid, "grid", tmp)
    assert result == "??#?????\n?..??..#\n?.?...??\n....????\n..??????\n(-0.01, -0.01) m -> cell (1,1)\n(-1.1, 0) m inside? false\n", result
    grid = grid[:grid.index("int main()")]
    compile_run(grid + r'''
#include <cassert>
int main() {
    OccupancyGrid g(5,5,1,0,0);
    std::vector<Cell> visited;
    traverse(g,.5,1.5,1.,1.,[&](Cell c){visited.push_back(c);});
    assert(visited.size()==2 && visited[0].ix==0 && visited[0].iy==1 &&
           visited[1].ix==1 && visited[1].iy==1);
    integrate_beam(g,.5,1.5,1.,1.);
    assert(g.glyph({1,1})=='#' && g.glyph({0,0})=='?');
    // Exhaustive half-cell/integer endpoints include mixed directions,
    // exact corners, all axis directions, and zero-length beams.
    for(int ax=0;ax<10;++ax)for(int ay=0;ay<10;++ay)
    for(int bx=0;bx<10;++bx)for(int by=0;by<10;++by) {
        const Cell start{ax/2,ay/2}, end{bx/2,by/2};
        visited.clear();
        traverse(g,ax*.5,ay*.5,bx*.5,by*.5,[&](Cell c){visited.push_back(c);});
        assert(visited.size()==static_cast<std::size_t>(1+std::abs(start.ix-end.ix)+std::abs(start.iy-end.iy)));
        assert(visited.front().ix==start.ix && visited.front().iy==start.iy);
        assert(visited.back().ix==end.ix && visited.back().iy==end.iy);
        for(auto c:visited) {
            assert(c.ix>=std::min(start.ix,end.ix)&&c.ix<=std::max(start.ix,end.ix));
            assert(c.iy>=std::min(start.iy,end.iy)&&c.iy<=std::max(start.iy,end.iy));
        }
    }
}
''', "grid-boundaries", tmp)
    print("PASS: published grid output, exact mixed-direction corner hit, 10,000 endpoint pairs")
    source = (SRC / "19-middleware-concepts.md").read_text()
    method = re.search(r"    void on_scan\(.*?\n    \}", source, re.S)[0]
    compile_run(r'''
#include <algorithm>
#include <cassert>
#include <cmath>
#include <limits>
#include <mutex>
#include <vector>
namespace sensor_msgs::msg { struct LaserScan { float range_max, range_min; std::vector<float> ranges; }; }
struct Stub {
    std::mutex mutex_;
    double nearest_m_ = 0;
''' + method + r'''
};
int main() {
    Stub s;
    const float nan=std::numeric_limits<float>::quiet_NaN(), inf=std::numeric_limits<float>::infinity();
    s.on_scan({3.0f,0.1f,{0.01f,4.5f,nan,inf,1.2f,2.3f}});
    assert(std::abs(s.nearest_m_-1.2)<1e-6);
    s.on_scan({3.f,.1f,{.1f,3.f}});
    assert(std::abs(s.nearest_m_-.1)<1e-6);
    s.on_scan({3.f,.1f,{3.f}});
    assert(s.nearest_m_==3.f);
    s.on_scan({3.f,.1f,{.01f,4.f,nan,inf}});
    assert(s.nearest_m_==0.f);
}
''', "scan", tmp)
    print("PASS: exact scan method with invalid readings, inclusive bounds, and empty valid set")
