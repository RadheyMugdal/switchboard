@echo off
cd /d "%~dp0website"
echo Deploying the Switchboard website to Vercel...
call npx --yes vercel deploy --prod --yes
echo.
echo Done. Share the "Production" link shown above.
pause
