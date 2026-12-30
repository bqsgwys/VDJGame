package scripts

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Exercise cmd.exe's real batch expansion, with both privileged commands
// replaced in a temporary copy. These tests must never modify firewall rules.
func TestFirewallBatchDryRun(t *testing.T) {
	dir := t.TempDir()
	stub := []byte("@echo off\r\necho %*>>calls.txt\r\nexit /b 0\r\n")
	if err := os.WriteFile(filepath.Join(dir, "stub.bat"), stub, 0644); err != nil {
		t.Fatal(err)
	}
	for _, action := range []string{"allow", "remove"} {
		file := action + "_firewall.bat"
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for _, tc := range []struct {
			port  string
			want  int
			admin bool
		}{
			{"", 1, false}, {"", 0, true}, {"12345", 0, true}, {"65535", 0, true}, {"65536", 2, true}, {"0", 2, true}, {"-1", 2, true}, {"001", 2, true}, {"abc", 2, true},
		} {
			t.Run(action+"_"+tc.port, func(t *testing.T) {
				admin := "0"
				if !tc.admin {
					admin = "1"
				}
				body := strings.ReplaceAll(string(raw), "net session", "cmd.exe /d /c exit "+admin)
				body = strings.ReplaceAll(body, "netsh advfirewall", "call stub.bat advfirewall")
				if strings.Contains(strings.ToLower(body), "netsh") || strings.Contains(strings.ToLower(body), "net session") {
					t.Fatal("unsafe fixture")
				}
				if err := os.WriteFile(filepath.Join(dir, "test.bat"), []byte(body), 0644); err != nil {
					t.Fatal(err)
				}
				logFile := filepath.Join(dir, "calls.txt")
				if err := os.WriteFile(logFile, nil, 0644); err != nil {
					t.Fatal(err)
				}
				cmd := exec.Command("cmd.exe", "/d", "/c", "test.bat", tc.port)
				cmd.Dir = dir
				cmd.Stdin = strings.NewReader("\r\n")
				output, err := cmd.CombinedOutput()
				code := 0
				var failure *exec.ExitError
				if errors.As(err, &failure) {
					code = failure.ExitCode()
				} else if err != nil {
					t.Fatal(err)
				}
				if code != tc.want {
					t.Fatalf("code %d, want %d: %s", code, tc.want, output)
				}
				if !tc.admin && !strings.Contains(string(output), "请右键以管理员身份运行") {
					t.Fatalf("missing warning %s", output)
				}
				calls, err := os.ReadFile(logFile)
				if err != nil {
					t.Fatal(err)
				}
				expected := ""
				if code == 0 {
					port := tc.port
					if port == "" {
						port = "8080"
					}
					rule := `rule name="VdjArcadeCore TCP ` + port + `" dir=in`
					expected = "advfirewall firewall delete " + rule + "\r\n"
					if action == "allow" {
						expected += "advfirewall firewall add " + rule + " action=allow protocol=TCP localport=" + port + " profile=private,public\r\n"
					}
				}
				if string(calls) != expected {
					t.Fatalf("got %q, want %q", calls, expected)
				}
			})
		}
	}
}
