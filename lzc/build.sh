#!/bin/sh
set -e

# ============================================================
# C2VSDX LazyCat (lzc) 打包构建脚本
# 1. 动态写 package.yml 版本
# 2. 后端：musl CPython 3.12 standalone 运行时 + 后端 Python 源码 + 纯 Python 依赖
#    （Alpine/musl 上运行；不再用 glibc PyInstaller 单文件二进制）
# 3. 前端：Vite 构建 dist/ 复制到 _lpk_content/frontend
# 4. 内置 musl Graphviz（dot + 插件 + config6），流程图/关系图布局
# 5. 写 version.json 与 scripts/start.sh（exec 路由启动后端）
# ============================================================

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# 版本号：优先 LPK_VERSION（剥离 v 前缀），其次 git tag，回退 frontend/package.json version
LPK_TAG="${LPK_VERSION:-}"
LPK_TAG="${LPK_TAG#v}"
if [ -z "$LPK_TAG" ]; then
  LPK_TAG=$(git -C "$PROJECT_ROOT" describe --tags --abbrev=0 2>/dev/null | sed 's/^v//' || true)
fi
if [ -z "$LPK_TAG" ]; then
  LPK_TAG=$(node -e "process.stdout.write(require('$PROJECT_ROOT/frontend/package.json').version)" 2>/dev/null || true)
fi
LPK_TAG="${LPK_TAG:-1.0.0}"
echo "Building C2VSDX LPK version: $LPK_TAG"

# 动态写入 package.yml
cat > "$SCRIPT_DIR/package.yml" <<PKGEOF
package: cloud.lazycat.app.c2vsdx
version: ${LPK_TAG}
name: 懒猫微锶
description: 自然语言或图片一键生成可编辑 Visio 图表（流程图/时序图/组成图/关系图/架构图/泳道图）
author: sikenali
license: MIT
homepage: https://github.com/sikenali/lzc2vsdx
min_os_version: 1.5.0
unsupported_platforms:
  - ios
locales:
  zh-CN:
    name: 懒猫微锶
    description: 自然语言或图片一键生成可编辑 Visio 图表（流程图/时序图/组成图/关系图/架构图/泳道图）
  en:
    name: 懒猫微锶
    description: Turn text or images into editable Visio diagrams (flowchart/sequence/composition/component/architecture/swimlane)
permissions:
  required:
    - net.internet
PKGEOF

# 清理旧产物
rm -rf "$SCRIPT_DIR/_lpk_content"
mkdir -p "$SCRIPT_DIR/_lpk_content/backend" "$SCRIPT_DIR/_lpk_content/frontend" "$SCRIPT_DIR/_lpk_content/graphviz" "$SCRIPT_DIR/_lpk_content/scripts" "$SCRIPT_DIR/_lpk_content/runtime"

# ============================================================
# 1. 后端源码（不再打包 PyInstaller 单文件；由 musl CPython 直接运行 .py）
# ============================================================
echo "Copying backend sources..."
for f in app.py jobs.py parser.py compact_layout.py; do
  if [ -f "$PROJECT_ROOT/backend/$f" ]; then
    cp -a "$PROJECT_ROOT/backend/$f" "$SCRIPT_DIR/_lpk_content/backend/"
  fi
done
# c2vsdx 包：排除 Windows 专用 graphviz-bin（20MB DLL）与 __pycache__
if [ -d "$PROJECT_ROOT/backend/c2vsdx" ]; then
  ( cd "$PROJECT_ROOT/backend" && tar cf - \
      --exclude='c2vsdx/graphviz-bin' \
      --exclude='c2vsdx/__pycache__' \
      c2vsdx ) | ( cd "$SCRIPT_DIR/_lpk_content/backend" && tar xf - )
fi
if [ ! -f "$SCRIPT_DIR/_lpk_content/backend/app.py" ]; then
  echo "ERROR: backend app.py missing"; exit 1
fi
echo "Backend sources: $(ls "$SCRIPT_DIR/_lpk_content/backend")"

# ============================================================
# 2. musl CPython 3.12 standalone 运行时（缓存 + 校验 sha256）
# ============================================================
PY_MUSL_URL="https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-x86_64-unknown-linux-musl-install_only_stripped.tar.gz"
PY_MUSL_SHA="0bc65be3823c51ce2d078b2c78dde841df212459401ce25a693ae7a61e1256ce"
PY_CACHE="$SCRIPT_DIR/_runtime_cache"
PY_TAR="$PY_CACHE/python-musl.tar.gz"
mkdir -p "$PY_CACHE"
CUR_SHA="$(sha256sum "$PY_TAR" 2>/dev/null | awk '{print $1}')"
if [ -f "$PY_TAR" ] && [ "$CUR_SHA" = "$PY_MUSL_SHA" ]; then
  echo "Using cached musl CPython runtime (sha ok)"
else
  echo "Downloading musl CPython 3.12 standalone..."
  rm -f "$PY_TAR"
  curl -fL --retry 3 -o "$PY_TAR" "$PY_MUSL_URL"
  ACTUAL_SHA="$(sha256sum "$PY_TAR" | awk '{print $1}')"
  if [ "$ACTUAL_SHA" != "$PY_MUSL_SHA" ]; then
    echo "ERROR: python-musl sha256 mismatch: $ACTUAL_SHA"; exit 1
  fi
fi
echo "Extracting musl CPython runtime..."
tar xzf "$PY_TAR" -C "$SCRIPT_DIR/_lpk_content/runtime/"
if [ ! -x "$SCRIPT_DIR/_lpk_content/runtime/python/bin/python3.12" ]; then
  echo "ERROR: runtime python3.12 missing after extract"; exit 1
fi

# ============================================================
# 3. 纯 Python 依赖复制进 musl 运行时（flask/werkzeug/jinja2/markupsafe/...）
#    来源：宿主 python 的 site-packages（构建机已 pip install -r backend/requirements.txt）
#    移除平台扩展（.so/.pyd/.dll），markupsafe 走纯 Python 回退
# ============================================================
PY_SITE="$SCRIPT_DIR/_lpk_content/runtime/python/lib/python3.12/site-packages"
mkdir -p "$PY_SITE"
HOST_SP="$(python3 -c "import flask,os;print(os.path.dirname(os.path.dirname(os.path.abspath(flask.__file__))))" 2>/dev/null || true)"
if [ -z "$HOST_SP" ] || [ ! -d "$HOST_SP" ]; then
  echo "ERROR: host python flask not found; run: python3 -m pip install -r backend/requirements.txt"
  exit 1
fi
echo "Copying pure-python deps from $HOST_SP ..."
for pkg in flask werkzeug jinja2 markupsafe itsdangerous click blinker graphviz; do
  if [ -d "$HOST_SP/$pkg" ]; then
    cp -a "$HOST_SP/$pkg" "$PY_SITE/"
  else
    echo "ERROR: missing package '$pkg' in $HOST_SP"; exit 1
  fi
  for di in "$HOST_SP/${pkg}-"*.dist-info; do
    if [ -d "$di" ]; then cp -a "$di" "$PY_SITE/"; fi
  done
done
# 移除任何原生扩展，保证纯 Python 在 musl 下可导入
find "$PY_SITE/markupsafe" "$PY_SITE/flask" "$PY_SITE/werkzeug" "$PY_SITE/jinja2" \
     "$PY_SITE/click" "$PY_SITE/itsdangerous" "$PY_SITE/blinker" "$PY_SITE/graphviz" \
     -type f \( -name '*.so' -o -name '*.so.*' -o -name '*.pyd' -o -name '*.dll' -o -name '*.dylib' \) \
     -delete 2>/dev/null || true
echo "Deps copied into runtime: $(ls "$PY_SITE" | tr '\n' ' ')"

# ============================================================
# 4. 前端：Vite 构建 dist/
# ============================================================
echo "Building frontend (Vite)..."
(
  cd "$PROJECT_ROOT/frontend"
  if [ ! -d node_modules ]; then npm ci; fi
  npm run build
)
if [ ! -f "$PROJECT_ROOT/frontend/dist/index.html" ]; then
  echo "ERROR: frontend build failed, dist/index.html missing"
  exit 1
fi
cp -a "$PROJECT_ROOT/frontend/dist/." "$SCRIPT_DIR/_lpk_content/frontend/"
echo "{\"version\":\"${LPK_TAG}\"}" > "$SCRIPT_DIR/_lpk_content/frontend/version.json"

# ============================================================
# 5. 内置 musl Graphviz（dot + 插件 + config6，已按 Alpine 3.20 打包）
# ============================================================
if [ ! -f "$SCRIPT_DIR/graphviz-musl.tar.gz" ]; then
  echo "ERROR: lzc/graphviz-musl.tar.gz missing"; exit 1
fi
tar xzf "$SCRIPT_DIR/graphviz-musl.tar.gz" -C "$SCRIPT_DIR/_lpk_content/graphviz/"
if [ ! -x "$SCRIPT_DIR/_lpk_content/graphviz/bin/dot" ]; then
  echo "ERROR: graphviz dot missing after extract"; exit 1
fi
echo "Bundled graphviz: $(ls "$SCRIPT_DIR/_lpk_content/graphviz/bin" 2>/dev/null | tr '\n' ' ')"

# ============================================================
# 6. 启动脚本：exec 路由启动后端（env 自给，见 lzc-manifest.yml）
# ============================================================
cat > "$SCRIPT_DIR/_lpk_content/scripts/start.sh" << 'STARTSCRIPT'
#!/bin/sh
set -e
mkdir -p /lzcapp/var/runtime /app/logs
chmod -R 777 /lzcapp/var/runtime 2>/dev/null || true

# ---- 运行时环境（与 lzc-manifest.yml 一致，自给自足） ----
export PYTHONUNBUFFERED=1
export PORT="${PORT:-8080}"
export C2VSDX_DIST=/lzcapp/pkg/content/frontend
export C2VSDX_RUNTIME=/lzcapp/var/runtime
export GRAPHVIZ_BIN=/lzcapp/pkg/content/graphviz/bin
export GVBINDIR=/lzcapp/pkg/content/graphviz/lib/graphviz
# musl 动态库：CPython 运行时 + Graphviz 插件/依赖
export LD_LIBRARY_PATH="/lzcapp/pkg/content/runtime/python/lib:/lzcapp/pkg/content/graphviz/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

cd /lzcapp/pkg/content/backend
exec /lzcapp/pkg/content/runtime/python/bin/python3.12 /lzcapp/pkg/content/backend/app.py >>/app/logs/backend.log 2>&1
STARTSCRIPT
chmod +x "$SCRIPT_DIR/_lpk_content/scripts/start.sh"

echo "Build complete: $SCRIPT_DIR/_lpk_content"
