# TEMPORARY: types a path into the open "Save As" dialog and presses Save.
param([string]$path)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]
function Find($root, $property, $value) {
  $condition = New-Object System.Windows.Automation.PropertyCondition($property, $value)
  for ($i = 0; $i -lt 60; $i++) {
    $element = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
    if ($element) { return $element }
    Start-Sleep -Milliseconds 500
  }
  throw "not found: $value"
}
$dialog = Find $AE::RootElement $AE::NameProperty 'Save As'
$box = Find $dialog $AE::AutomationIdProperty '1001'
$box.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($path)
$save = Find $dialog $AE::AutomationIdProperty '1'
$save.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
