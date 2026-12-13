@echo off
setlocal EnableExtensions

set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

echo ==================================================
echo   TacticalLens - Starting Backend and Frontend
echo ==================================================
echo.

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH. Please install Node.js v20+ and try again.
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%backend-2\package.json" (
    echo [ERROR] Could not find backend-2\package.json in "%ROOT_DIR%".
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%frontend\package.json" (
    echo [ERROR] Could not find frontend\package.json in "%ROOT_DIR%".
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%backend-2\node_modules" (
    echo [INFO] Installing backend-2 dependencies...
    pushd "%ROOT_DIR%backend-2"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Failed to install backend-2 dependencies.
        pause
        exit /b 1
    )
    popd
)

if not exist "%ROOT_DIR%frontend\node_modules" (
    echo [INFO] Installing frontend dependencies...
    pushd "%ROOT_DIR%frontend"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Failed to install frontend dependencies.
        pause
        exit /b 1
    )
    popd
)

echo [1/2] Launching Backend server (backend-2: npm run dev)...
start "TacticalLens Backend" /D "%ROOT_DIR%backend-2" cmd /k "npm run dev"

echo [2/2] Launching Frontend dev server (frontend: npm run dev)...
start "TacticalLens Frontend" /D "%ROOT_DIR%frontend" cmd /k "npm run dev"

echo.
echo Both development servers are starting in separate windows:
echo   - Backend API:  http://localhost:8000
echo   - Frontend App: http://localhost:5173
echo.
echo Close each terminal window (or press Ctrl+C inside it) to stop the servers.
endlocal
