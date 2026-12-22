# TEMPORARY run-time check: launches the installed app and uses it through Windows UI Automation.
param([string]$exe)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]
$Scope = [System.Windows.Automation.TreeScope]
$Any = [System.Windows.Automation.Condition]::TrueCondition
$nepal = -join [char[]](0x0928, 0x0947, 0x092A, 0x093E, 0x0932)
$done = @()
$types = [System.Windows.Automation.ControlType]

function Find($root, [scriptblock]$match, $what) {
  for ($i = 0; $i -lt 60; $i++) {
    foreach ($e in $root.FindAll($Scope::Descendants, $Any)) {
      if (& $match $e.Current) { return $e }
    }
    Start-Sleep -Milliseconds 700
  }
  $seen = $root.FindAll($Scope::Descendants, $Any) | ForEach-Object { $_.Current.Name } | Where-Object { $_ } | Select-Object -First 50
  throw "not found: $what. On screen: $($seen -join ' | ')"
}
function ValueOf($e) { $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern) }
function Press($e) { $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }

try {
  $app = Start-Process -FilePath $exe -PassThru
  $window = $null
  for ($i = 0; $i -lt 60 -and -not $window; $i++) {
    Start-Sleep -Milliseconds 700
    $window = $AE::RootElement.FindFirst($Scope::Children, (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'Nepali Font Converter')))
  }
  if (-not $window) { throw "no window; exited: $($app.HasExited)" }
  $done += 'starts'

  $box = Find $window { param($c) $c.ControlType -eq $types::Edit -and $c.Name -eq 'Preeti' } 'input box'
  (ValueOf $box).SetValue('g]kfn')
  $out = Find $window { param($c) $c.ControlType -eq $types::Edit -and $c.Name -like 'Unicode*' } 'output box'
  Start-Sleep -Seconds 2
  $text = (ValueOf $out).Current.Value
  if ($text -ne $nepal) { throw "conversion gave '$text'" }
  $done += 'converts'

  Press (Find $window { param($c) $c.ControlType -eq $types::Button -and $c.Name -eq 'Save as a text file' } 'Save button')
  $dialog = Find $AE::RootElement { param($c) $c.ControlType -eq $types::Window -and $c.Name -eq 'Save As' } 'Save As dialog'
  # the classic dialog's controls show up as plain panes, so press its default button with a window message
  Find $dialog { param($c) $c.AutomationId -eq '1001' -and $c.Name -like 'nepali-text-uni*' } 'suggested file name' | Out-Null
  Add-Type -Namespace Win32 -Name User32 -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr h, uint msg, System.IntPtr w, System.IntPtr l);'
  [Win32.User32]::PostMessage([IntPtr]$dialog.Current.NativeWindowHandle, 0x0111, [IntPtr]1, [IntPtr]::Zero) | Out-Null
  $status = (Find $window { param($c) $c.Name -like 'Saved *' } 'Saved message').Current.Name
  $target = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'nepali-text-uni.txt'
  $saved = [System.IO.File]::ReadAllText($target).TrimStart([char]0xFEFF)
  if ($saved -ne $nepal) { throw "file contains '$saved'" }
  $done += "Save As writes the file ($status)"

  if ($app.HasExited) { throw 'the app exited' }
  & "$PSScriptRoot\screen.ps1"
  Write-Output "::notice title=windows-result::PASS: $($done -join '; ')"
  Stop-Process -Id $app.Id
} catch {
  try { & "$PSScriptRoot\screen.ps1" } catch {}
  $why = "FAIL after [$($done -join '; ')] at line $($_.InvocationInfo.ScriptLineNumber): $_"
  if ($dialog) {
    $parts = $dialog.FindAll($Scope::Descendants, $Any) | ForEach-Object { $c = $_.Current; if ($c.Name -match 'File name|Save|nepali' -or $c.AutomationId -match '^(1|1001)$') { "$($c.ControlType.ProgrammaticName.Split('.')[-1]) id=$($c.AutomationId) name=$($c.Name)" } }
    $why += " DIALOG: $($parts -join ' / ')"
  }
  if ($why.Length -gt 3000) { $why = $why.Substring(0, 3000) }
  Write-Output "::error title=windows-result::$($why.Replace('%', '%25').Replace("`r", '').Replace("`n", '%0A'))"
  exit 1
}
