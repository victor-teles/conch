# The "other app": one bright color, so a black border or an opaque corner on
# the launcher shows up, both in the screenshots and in the pixel check.
Add-Type -AssemblyName System.Drawing, System.Windows.Forms

$form = [System.Windows.Forms.Form]::new()
$form.Text = "Smoke Backdrop"
$form.BackColor = [System.Drawing.Color]::FromArgb(255, 170, 40)
$form.FormBorderStyle = "None"
$form.StartPosition = "Manual"
$form.Bounds = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
[System.Windows.Forms.Application]::Run($form)
