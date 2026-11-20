"""Independent Windows API checks. Run with python tests/windows_handles.py."""
import ctypes
from ctypes import wintypes
from contextlib import contextmanager
from pathlib import Path
import os
import subprocess
import tempfile
import unittest

if os.name == "nt":
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    create = kernel.CreateFileW
    create.restype = wintypes.HANDLE
    create.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                       wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.GetFileInformationByHandleEx.argtypes = [wintypes.HANDLE, ctypes.c_int,
                                                    wintypes.LPVOID, wintypes.DWORD]

@contextmanager
def pin(path):
    handle = create(str(path), 0x81, 1, None, 3, 0x02000000 | 0x00200000, None)
    if handle == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        yield handle
    finally:
        kernel.CloseHandle(handle)

@unittest.skipUnless(os.name == "nt", "Windows only")
class DirectoryHandles(unittest.TestCase):
    def test_parent_pin_allows_child_creation_and_preserves_existing_bytes(self):
        with tempfile.TemporaryDirectory(prefix="cw-fiction-") as temp:
            root = Path(temp)
            with pin(root):
                folder = root / "11-20-26" / "Cartel"
                folder.mkdir(parents=True)
                fixture = folder / "sentinel.bin"
                fixture.write_bytes(b"fiction")
                with pin(folder):
                    folder.mkdir(exist_ok=True)
                    self.assertEqual(list(folder.iterdir()), [fixture])
                    self.assertEqual(fixture.read_bytes(), b"fiction")
                    with self.assertRaises(OSError):
                        folder.rename(root / "Other")
    def test_open_reparse_point_observes_junction_itself(self):
        with tempfile.TemporaryDirectory(prefix="cw-fiction-") as temp:
            root = Path(temp)
            target = root / "DemoA"
            target.mkdir()
            link = root / "DemoB"
            subprocess.run(["cmd.exe", "/d", "/c", "mklink", "/J", str(link), str(target)],
                           check=True)
            with pin(link) as handle:
                info = (wintypes.DWORD * 2)()
                self.assertTrue(kernel.GetFileInformationByHandleEx(handle, 9, ctypes.byref(info), ctypes.sizeof(info)))
                self.assertTrue(info[0] & 0x400)
if __name__ == "__main__":
    unittest.main(verbosity=2)
