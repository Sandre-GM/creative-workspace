$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

public static class CiDirectory
{
    [StructLayout(LayoutKind.Sequential)]
    private struct FileInfo
    {
        public uint Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME Creation, Access, Write;
        public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFileW(string path, uint access, uint share,
        IntPtr security, uint disposition, uint flags, IntPtr template);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern uint GetFinalPathNameByHandleW(SafeFileHandle handle, StringBuilder path, uint length, uint flags);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInfo info);

    public static (string Path, string Identity) Read(string path)
    {
        const uint ReadAttributes = 0x80, ShareRead = 1, OpenExisting = 3;
        const uint BackupSemantics = 0x02000000, OpenReparsePoint = 0x00200000;
        using var handle = CreateFileW(path, ReadAttributes, ShareRead, IntPtr.Zero, OpenExisting,
            BackupSemantics | OpenReparsePoint, IntPtr.Zero);
        if (handle.IsInvalid || !GetFileInformationByHandle(handle, out FileInfo info))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        if ((info.Attributes & 0x410) != 0x10)
            throw new InvalidOperationException("Se esperaba un directorio ordinario.");
        var buffer = new StringBuilder(32768);
        uint length = GetFinalPathNameByHandleW(handle, buffer, (uint)buffer.Capacity, 0);
        if (length == 0) throw new Win32Exception(Marshal.GetLastWin32Error());
        if (length >= buffer.Capacity) throw new InvalidOperationException("Nombre final demasiado largo.");
        string finalPath = buffer.ToString();
        if (!finalPath.StartsWith(@"\\?\", StringComparison.Ordinal))
            throw new InvalidOperationException("Nombre final inesperado.");
        return (finalPath.Substring(4), $"{info.Volume:X8}:{info.IndexHigh:X8}{info.IndexLow:X8}");
    }
}
'@

function Assert-OrdinaryPath([string] $Path) {
    if ($Path -notmatch '^[A-Za-z]:\\' -or $Path -match '~' -or [IO.Path]::GetFullPath($Path) -cne $Path) {
        throw "Se esperaba una ruta DOS larga absoluta ($Path)."
    }
    $directory = [IO.DirectoryInfo]::new($Path)
    while ($null -ne $directory) {
        $attributes = (Get-Item -LiteralPath $directory.FullName -Force).Attributes
        if (-not ($attributes -band [IO.FileAttributes]::Directory) -or
            ($attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Antecesor con atributos inesperados ($($directory.FullName))."
        }
        $directory = $directory.Parent
    }
}

Assert-OrdinaryPath $env:RUNNER_TEMP
$runnerTemp = [CiDirectory]::Read($env:RUNNER_TEMP)
if ($runnerTemp.Item1 -ine $env:RUNNER_TEMP) { throw 'RUNNER_TEMP y su ruta física difieren.' }
$testTemp = Join-Path $runnerTemp.Item1 "Effic-Work-CI-$([Guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $testTemp | Out-Null
Assert-OrdinaryPath $testTemp
$candidate = [CiDirectory]::Read($testTemp)
$reopened = [CiDirectory]::Read($candidate.Item1)
if ($candidate.Item1 -ine $testTemp -or $candidate.Item2 -cne $reopened.Item2 -or
    (Split-Path -Parent $candidate.Item1) -ine $runnerTemp.Item1) {
    throw 'El temporal no conserva el nombre y la identidad esperados.'
}
Write-Host "Temporal validado=$($candidate.Item1) Identidad=$($candidate.Item2)"

$env:TEMP = $candidate.Item1
$env:TMP = $candidate.Item1

$probe = Join-Path $testTemp 'probe.rs'
$probeExe = Join-Path $testTemp 'probe.exe'
'fn main() { println!("{}", std::env::temp_dir().display()); }' | Set-Content -LiteralPath $probe -Encoding utf8
rustc --crate-name ci_temp_probe $probe -o $probeExe
if ((& $probeExe).TrimEnd('\') -ine $candidate.Item1) { throw 'Rust no tomó la ruta larga validada.' }
