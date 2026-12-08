param([ValidateSet('menu','login','check','android','dev')][string]$Action='menu')
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$nodeCommand=Get-Command node.exe -ErrorAction SilentlyContinue
if($nodeCommand){$node=$nodeCommand.Source}else{$node=Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'}
if(-not(Test-Path -LiteralPath $node)){throw 'Nie znaleziono Node.js. Zainstaluj Node.js LTS i otworz ponownie ten plik.'}
$env:PATH=(Split-Path -Parent $node)+';'+(Join-Path $PSScriptRoot 'node_modules/.bin')+';'+$env:PATH
$localNpm=Join-Path $PSScriptRoot '../outputs/npm11-tools/package/bin/npm-cli.js'
if(-not(Get-Command npm.cmd -ErrorAction SilentlyContinue) -and (Test-Path $localNpm)){$env:PATH=(Join-Path $PSScriptRoot 'windows-bin')+';'+$env:PATH}
if(-not(Get-Command git.exe -ErrorAction SilentlyContinue)){
  $desktop=Join-Path $env:LOCALAPPDATA 'GitHubDesktop'
  if(Test-Path $desktop){
    $git=Get-ChildItem -LiteralPath $desktop -Directory -Filter 'app-*' | Sort-Object Name -Descending | ForEach-Object {Join-Path $_.FullName 'resources/app/git/cmd/git.exe'} | Where-Object {Test-Path $_} | Select-Object -First 1
    if($git){$env:PATH=(Split-Path -Parent $git)+';'+$env:PATH}
  }
}
$eas=Join-Path $PSScriptRoot 'node_modules/eas-cli/bin/run'
if(-not(Test-Path -LiteralPath $eas)){throw 'Brak zaleznosci aplikacji. W folderze mobile wykonaj npm ci.'}
if($Action -eq 'menu'){
  Write-Host 'Wystawiacz - aplikacja mobilna'
  Write-Host '1. Zaloguj do Expo w przegladarce (bez budowania aplikacji)'
  Write-Host '2. Sprawdz konto i projekt Expo'
  Write-Host '3. Zbuduj testowy APK na Androida (zuzywa limit Expo Build)'
  Write-Host '4. Uruchom serwer programistyczny'
  $choice=Read-Host 'Wybierz 1-4'
  $Action=switch($choice){'1'{'login'}'2'{'check'}'3'{'android'}'4'{'dev'}default{throw 'Nie wybrano opcji.'}}
}
switch($Action){
  'login'{& $node $eas login --browser;if($LASTEXITCODE -eq 0){& $node $eas project:info}}
  'check'{& $node $eas whoami;if($LASTEXITCODE -eq 0){& $node $eas project:info}}
  'android'{
    Write-Host 'Samodzielny APK Wystawiacza z logowaniem i synchronizacja danych sesji (bez wysylania zdjec). Instaluj na obecnej aplikacji bez kasowania danych.'
    if((Read-Host 'Wyslac kod do Expo i rozpoczac build APK? Wpisz TAK') -ne 'TAK'){return}
    & $node $eas build --platform android --profile preview
  }
  'dev'{& $node (Join-Path $PSScriptRoot 'node_modules/expo/bin/cli') start --dev-client}
}
if($LASTEXITCODE -ne 0){throw 'Polecenie Expo nie powiodlo sie. Przekaz komunikat bledu, ale nie haslo ani token.'}
