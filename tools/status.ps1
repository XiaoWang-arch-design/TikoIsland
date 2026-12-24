# Optional status-only hook. No stdin, transcripts or prompts are read.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet("codex","claude")][string]$Source,
    [Parameter(Mandatory)][ValidateSet("UserPromptSubmit","PreToolUse","PermissionRequest","PostToolUse","Stop","Interrupt","StopFailure","SessionEnd")][string]$Event
)
$ErrorActionPreference="Stop"
try {
    $folder=Join-Path $env:LOCALAPPDATA "TikoIsland\signals"
    [void][System.IO.Directory]::CreateDirectory($folder)
    if ((Get-Item -LiteralPath $folder).Attributes -band [IO.FileAttributes]::ReparsePoint) {exit 0}
    $file=Join-Path $folder ($Source.ToLowerInvariant()+".json")
    if ((Test-Path -LiteralPath $file) -and ((Get-Item -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint)){exit 0}
    $eventInfo=@{hook_event_name=$Event; timestamp=[DateTime]::UtcNow.ToString("o")}
    [IO.File]::WriteAllText($file,($eventInfo | ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
} catch {exit 0}
exit 0
