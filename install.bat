@echo off
setlocal
title UNRELEASED GS Setup
cd /d "%~dp0"

if not exist "package.json" goto :notextracted

echo.
echo [1/4] Checking Node.js...
call :checknode
if not errorlevel 1 goto :packages

echo Node.js 22.13 or newer is needed. Installing the current LTS version...
where winget >nul 2>&1
if errorlevel 1 goto :nowinget
winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
if errorlevel 1 winget upgrade --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
rem This window does not see the new PATH yet, so add the default install folder.
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call :checknode
if errorlevel 1 goto :nodefailed

:packages
echo.
echo [2/4] Installing packages. This can take a few minutes...
call npm install
if errorlevel 1 goto :failed

echo.
echo [3/4] Building the Windows installer. This downloads Electron the first time...
call npm run dist
if errorlevel 1 goto :buildfailed

echo.
echo [4/4] Installing UNRELEASED GS...
start "" /wait "release\UNRELEASED-GS-Setup.exe"
if errorlevel 1 goto :failed
echo.
echo Done. UNRELEASED GS now has its own desktop and Start menu shortcuts.
echo It no longer needs this folder or Node.js.
pause
exit /b 0

:checknode
where node >nul 2>&1
if errorlevel 1 exit /b 1
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
exit /b %errorlevel%

:notextracted
echo package.json was not found next to this file.
echo Right-click the zip, choose "Extract All", then run install.bat from the extracted folder.
goto :end

:nowinget
echo Windows Package Manager (winget) is not available on this PC.
echo Install the Node.js LTS version from https://nodejs.org and run this file again.
goto :end

:nodefailed
echo Node.js could not be set up automatically.
echo Install the LTS version from https://nodejs.org, restart your PC, and run this file again.
goto :end

:buildfailed
echo.
echo If the error mentions "symbolic link", turn on Developer Mode in Windows Settings and run this again.

:failed
echo.
echo Setup stopped because of the error shown above.

:end
echo.
pause
exit /b 1
