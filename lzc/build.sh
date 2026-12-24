#!/bin/sh
set -e

# ============================================================
# C2VSDX LazyCat (lzc) 打包构建脚本
# 1. 动态写 package.yml 版本
# 2. 后端：PyInstaller onefile 自包含 Flask 可执行文件（复用 scripts/build_backend.py）
# 3. 前端：Vite 构建 dist/ 复制到 _lpk_content/frontend
# 4. 复制内置 Linux Graphviz（流程图/关系图布局）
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
name: C2VSDX 图表生成器
description: 自然语言或图片一键生成可编辑 Visio 图表（流程图/时序图/组成图/关系图/架构图/泳道图）
author: sikenali
license: MIT
homepage: https://github.com/sikenali/lzc2vsdx
min_os_version: 1.5.0
unsupported_platforms:
  - ios
locales:
  zh-CN:
    name: C2VSDX 图表生成器
    description: 自然语言或图片一键生成可编辑 Visio 图表（流程图/时序图/组成图/关系图/架构图/泳道图）
  en:
    name: C2VSDX
    description: Turn text or images into editable Visio diagrams (flowchart/sequence/composition/component/architecture/swimlane)
permissions:
  required:
    - net.internet
PKGEOF

# 清理旧产物
rm -rf "$SCRIPT_DIR/_lpk_content"
mkdir -p "$SCRIPT_DIR/_lpk_content/backend" "$SCRIPT_DIR/_lpk_content/frontend" "$SCRIPT_DIR/_lpk_content/graphviz" "$SCRIPT_DIR/_lpk_content/scripts"

# 1. 后端：PyInstaller onefile 自包含可执行文件
echo "Building backend (PyInstaller onefile)..."
(
  cd "$PROJECT_ROOT" && python3 scripts/build_backend.py
) 2>&1 | tail -5
if [ ! -f "$PROJECT_ROOT/electron/resources/backend/c2vsdx-backend" ]; then
  echo "ERROR: backend binary missing"
  exit 1
fi
cp -a "$PROJECT_ROOT/electron/resources/backend/c2vsdx-backend" "$SCRIPT_DIR/_lpk_content/backend/"
chmod +x "$SCRIPT_DIR/_lpk_content/backend/c2vsdx-backend"

# 2. 前端：Vite 构建 dist/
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

# 3. 内置 Linux Graphviz（若尚未 bundle 则按系统 graphviz 打包）
if [ ! -x "$PROJECT_ROOT/electron/resources/graphviz-linux/bin/dot" ]; then
  bash "$PROJECT_ROOT/scripts/bundle_graphviz_linux.sh" || true
fi
if [ -d "$PROJECT_ROOT/electron/resources/graphviz-linux" ]; then
  cp -a "$PROJECT_ROOT/electron/resources/graphviz-linux/." "$SCRIPT_DIR/_lpk_content/graphviz/"
fi
if [ -x "$SCRIPT_DIR/_lpk_content/graphviz/bin/dot" ]; then
  echo "Bundled graphviz: $(ls "$SCRIPT_DIR/_lpk_content/graphviz/bin" 2>/dev/null | tr '\n' ' ')"
else
  echo "WARNING: graphviz dot not bundled; 流程图/关系图布局可能依赖宿主 dot"
fi

# 4. 启动脚本：exec 路由启动后端（env 来自 lzc-manifest.yml）
cat > "$SCRIPT_DIR/_lpk_content/scripts/start.sh" << 'STARTSCRIPT'
#!/bin/sh
set -e
mkdir -p /lzcapp/var/runtime /app/logs
chmod -R 777 /lzcapp/var/runtime 2>/dev/null || true

# 后端读取 PORT / C2VSDX_DIST / C2VSDX_RUNTIME / GRAPHVIZ_BIN 等（见 lzc-manifest.yml environment）
exec /lzcapp/pkg/content/backend/c2vsdx-backend >>/app/logs/backend.log 2>&1
STARTSCRIPT
chmod +x "$SCRIPT_DIR/_lpk_content/scripts/start.sh"

echo "Build complete: $SCRIPT_DIR/_lpk_content"
