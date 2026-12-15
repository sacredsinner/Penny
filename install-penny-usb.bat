@echo off
title Install Penny on your phone (USB)
echo Installing the latest Penny app on your USB-connected phone...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-penny-usb.ps1"
echo.
pause
