<#
.SYNOPSIS
  游戏开发实战指南（game-dev-guide）17 联 Agent Skills 一键安装脚本（Windows PowerShell）。
  支持本地仓库运行，也支持无需 git clone / 无需 Node 的远程一行命令：
    irm https://raw.githubusercontent.com/chaojijunquan/game-dev-guide/main/scripts/install_skills.ps1 | iex
  注意：本文件必须保持 UTF-8 无 BOM + LF 编码，否则 irm | iex 会解析失败！
#>
param(
  [string[]]$Targets = @(
    (Join-Path $HOME '.claude\skills'),
    (Join-Path $HOME '.codex\skills'),
    (Join-Path $HOME '.agents\skills'),
    (Join-Path $HOME '.gemini\config\skills'),
    (Join-Path $HOME '.kimi-code\skills'),
    (Join-Path $HOME '.kimi\skills')
  ),
  [string]$Repo = $(if ($env:SKILL_REPO) { $env:SKILL_REPO } else { 'chaojijunquan/game-dev-guide' }),
  [string]$Ref = $(if ($env:SKILL_REF) { $env:SKILL_REF } else { 'main' })
)

$ErrorActionPreference = 'Stop'
$SkillNames = @(
  'game-dev-principles',
  'game-combat-rules',
  'game-combat-ai',
  'game-turnbased-vfx',
  'game-strategy-ui',
  'game-gear-paperdoll',
  'game-progression',
  'game-world-exploration',
  'game-economy-survival',
  'game-building-domain',
  'game-quests-narrative',
  'game-dev-process',
  'game-action-fantasy',
  'game-action-wuxia',
  'game-action-xianxia',
  'game-action-iso-arpg',
  'game-action-core'
)

$LocalSrc = $null
if ($PSScriptRoot) {
  $candidate = Join-Path (Split-Path -Parent $PSScriptRoot) 'skills'
  if (Test-Path (Join-Path $candidate 'game-dev-principles\SKILL.md')) {
    $LocalSrc = $candidate
  }
}

$TmpDir = $null
try {
  if ($LocalSrc) {
    $SrcRoot = $LocalSrc
    Write-Host "[INFO] Local mode: $SrcRoot" -ForegroundColor Cyan
  } else {
    $TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("game-dev-skills-" + [System.Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $TmpDir -Force | Out-Null
    $ZipPath = Join-Path $TmpDir 'repo.zip'
    $ZipUrl = "https://github.com/$Repo/archive/refs/heads/$Ref.zip"
    Write-Host "[INFO] Downloading $ZipUrl ..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $ZipUrl -OutFile $ZipPath -UseBasicParsing
    Expand-Archive -Path $ZipPath -DestinationPath $TmpDir -Force
    $Extracted = Get-ChildItem -Path $TmpDir -Directory | Select-Object -First 1
    if (-not $Extracted) { throw "Archive extraction failed." }
    $SrcRoot = Join-Path $Extracted.FullName 'skills'
    if (-not (Test-Path $SrcRoot)) { throw "skills/ directory not found in downloaded archive." }
  }

  foreach ($target in $Targets) {
    if (-not (Test-Path $target)) {
      New-Item -ItemType Directory -Path $target -Force | Out-Null
    }
    foreach ($skill in $SkillNames) {
      $src = Join-Path $SrcRoot $skill
      if (-not (Test-Path (Join-Path $src 'SKILL.md'))) {
        throw "Skill missing SKILL.md: $src"
      }
      $dst = Join-Path $target $skill
      if (Test-Path $dst) { Remove-Item -Path $dst -Recurse -Force }
      Copy-Item -Path $src -Destination $dst -Recurse -Force
    }
    Write-Host "[OK] Installed $($SkillNames.Count) skill(s) -> $target" -ForegroundColor Green
  }

  Write-Host "`nDone! Restart your CLI / IDE session to load all 17 game-dev-guide skills." -ForegroundColor Cyan
}
finally {
  if ($TmpDir -and (Test-Path $TmpDir)) {
    Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
