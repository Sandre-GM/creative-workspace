# Run locally in PowerShell 7 from a clean, approved checkout. Never run in CI.
param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Revision,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{64}$')][string]$Sha256,
    [Parameter(Mandatory)][string]$ArtifactDirectory,
    [Parameter(Mandatory)][string]$Notes,
    [Parameter(Mandatory)][string]$PrivateKey
)
$ErrorActionPreference = 'Stop'
if ($env:CI -or $env:GITHUB_ACTIONS) { throw 'Firma exclusivamente local.' }
$head = git rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $head -ne $Revision) { throw 'Revisión incorrecta.' }
$changes = git status --porcelain
if ($LASTEXITCODE -ne 0 -or $changes) { throw 'Se requiere una copia limpia.' }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if ($version -cnotmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') { throw 'Versión inestable.' }
$file = Join-Path $ArtifactDirectory "Creative Workspace_${version}_x64-setup.exe"
$record = (Get-Content -LiteralPath (Join-Path $ArtifactDirectory 'build.txt') -Raw).Trim()
if ($record -ne "$Revision $Sha256" -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $Sha256) {
    throw 'El artefacto difiere de la revisión y huella aprobadas.'
}
$publicKey = 'src-tauri/stable.pub'
git ls-files --error-unmatch $publicKey | Out-Null
if ($LASTEXITCODE -ne 0 -or (Get-Content -LiteralPath "$PrivateKey.pub" -Raw).Trim() -cne (Get-Content -LiteralPath $publicKey -Raw).Trim()) {
    throw 'Comprueba la clave pública del propietario.'
}
if (!(Get-Content -LiteralPath $Notes -Raw).Trim()) { throw 'Faltan notas.' }
$output = Join-Path $ArtifactDirectory "v$version"
if ((Test-Path -LiteralPath "$file.sig") -or (Test-Path -LiteralPath $output)) { throw 'Usa un directorio de ensayo nuevo.' }
if (Get-ChildItem Env: | Where-Object Name -Match '^TAURI_(SIGNING_PRIVATE_KEY|PRIVATE_KEY)') {
    throw 'Abre una sesión limpia sin credenciales de firma heredadas.'
}
$password = Read-Host 'Contraseña de la clave local' -AsSecureString
if (!$password.Length) { throw 'La clave debe estar protegida.' }
try {
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Net.NetworkCredential]::new('', $password).Password
    node node_modules/@tauri-apps/cli/tauri.js signer sign -f $PrivateKey --app-version $version $file *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Firma fallida.' }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
    $password.Dispose()
}
New-Item -ItemType Directory -Path $output | Out-Null
node scripts/release-manifest.mjs "v$version" $file $publicKey $Notes (Join-Path $output 'latest.json')
if ($LASTEXITCODE -ne 0) { throw 'Validación de firma o manifiesto fallida.' }
$asset = Join-Path $output "Creative-Workspace_${version}_x64-setup.exe"
if ((Get-FileHash -LiteralPath $asset).Hash -ne $Sha256) { throw 'Cambió el instalador firmado.' }
Copy-Item -LiteralPath $Notes -Destination (Join-Path $output 'notas.md')
$sums = Get-ChildItem -LiteralPath $output -File | Sort-Object Name | ForEach-Object {
    "$((Get-FileHash -LiteralPath $_.FullName).Hash)  $($_.Name)"
}
$sums | Set-Content -LiteralPath (Join-Path $output 'SHA256SUMS.txt') -Encoding ascii
