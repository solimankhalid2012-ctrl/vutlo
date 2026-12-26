@echo off
chcp 65001 >nul
title Vutlo Home
cd /d "%~dp0"
node scripts\home-helper.mjs
pause
