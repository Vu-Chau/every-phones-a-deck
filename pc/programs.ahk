#Requires AutoHotkey v2.0
; Shared by the scripts here: the programs the deck can go to and start.
; window = how to recognise its window, start = what starts it. "steam:" and a number is a game.
Chrome := A_ProgramFiles "\Google\Chrome\Application\chrome.exe"   ; the full path, as other programs bring their own
Programs := Map(
    "edge", {window: "ahk_class Chrome_WidgetWin_1 ahk_exe msedge.exe", start: "msedge.exe"},
    "chrome", {window: "ahk_class Chrome_WidgetWin_1 ahk_exe " Chrome, start: '"' Chrome '"'},
    "files", {window: "ahk_class CabinetWClass ahk_exe explorer.exe", start: "explorer.exe"},
    "remote", {window: "ahk_exe mstsc.exe", start: "mstsc.exe"},
    "dota", {window: "ahk_exe dota2.exe", start: "steam://rungameid/570"})
OurApp := "Phone deck"   ; the app to change the buttons is an Edge window too, but not the one meant
WindowOf(name) => WinExist(Programs[name].window, , OurApp)
