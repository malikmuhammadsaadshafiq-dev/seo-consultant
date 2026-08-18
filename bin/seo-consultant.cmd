@echo off
REM Windows launcher placed on PATH by Claude Code.
setlocal
set "HERE=%~dp0"
set "ROOT=%HERE%.."

if not exist "%ROOT%\dist\cli\index.js" (
  echo seo-consultant: the plugin has not been built yet. 1>&2
  echo   Run: cd "%ROOT%" ^&^& npm install ^&^& npm run build 1>&2
  exit /b 70
)

node "%ROOT%\dist\cli\index.js" %*
