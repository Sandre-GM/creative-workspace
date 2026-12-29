Unicode true
Name "Creative Workspace D.2 Test Fixture"
OutFile "cw-updater-lab-x64-setup.exe"
InstallDir "$TEMP\org.creativeworkspace.updater-test"
RequestExecutionLevel user
VIProductVersion "0.1.1.0"
VIAddVersionKey "ProductName" "Creative Workspace D.2 Test Fixture"
VIAddVersionKey "FileDescription" "Download and signature test only"
VIAddVersionKey "FileVersion" "0.1.1"
VIAddVersionKey "LegalCopyright" "Creative Workspace contributors"

; This download fixture has no installation actions, even if launched manually.
Function .onInit
  Abort
FunctionEnd

Section
SectionEnd
