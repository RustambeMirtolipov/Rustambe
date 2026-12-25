package main

import (
	"os/exec"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// keepAwake — server ishlayotganda kompyuter uyquga ketmaydi (ekran o'chishi mumkin)
func keepAwake() {
	const esContinuous, esSystemRequired = 0x80000000, 0x00000001
	go func() {
		// Holat oqimga (thread) bog'liq — alohida oqimda ushlab turiladi
		lockThread()
		windows.NewLazySystemDLL("kernel32.dll").NewProc("SetThreadExecutionState").Call(uintptr(esContinuous | esSystemRequired))
		select {}
	}()
}

func diskFree(p string) (uint64, error) {
	u, err := windows.UTF16PtrFromString(p)
	if err != nil {
		return 0, err
	}
	var free uint64
	err = windows.GetDiskFreeSpaceEx(u, &free, nil, nil)
	return free, err
}

func openBrowser(u string) { _ = exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start() }

// autostart — faqat shu foydalanuvchi uchun, administrator huquqisiz
func autostart(exe string, on bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Run`, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	if !on {
		if err := k.DeleteValue("RPortalServer"); err != nil && err != registry.ErrNotExist {
			return err
		}
		return nil
	}
	return k.SetStringValue("RPortalServer", `"`+exe+`"`)
}
