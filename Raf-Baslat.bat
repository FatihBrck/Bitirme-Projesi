@echo off
title Raf
rem PowerShell 7 veya VS Code icinden acilinca devralinan modul yolu 5.1 surumunu bozar.
set "PSModulePath="
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Raf-Baslat.ps1"
if errorlevel 1 pause
