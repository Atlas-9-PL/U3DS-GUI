use std::ffi::{c_void, OsStr};
use std::fs::File;
use std::io;
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::path::Path;
use std::ptr::{null, null_mut};

type RawHandlePtr = *mut c_void;
type HpCon = *mut c_void;

const INVALID_HANDLE_VALUE: RawHandlePtr = -1isize as RawHandlePtr;
const STARTF_USESTDHANDLES: u32 = 0x0000_0100;
const EXTENDED_STARTUPINFO_PRESENT: u32 = 0x0008_0000;
const PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE: usize = 0x0002_0016;
const DUPLICATE_SAME_ACCESS: u32 = 0x0000_0002;
const INFINITE: u32 = 0xFFFF_FFFF;

#[repr(C)]
#[derive(Clone, Copy)]
struct Coord {
    x: i16,
    y: i16,
}

#[repr(C)]
struct StartupInfoW {
    cb: u32,
    lp_reserved: *mut u16,
    lp_desktop: *mut u16,
    lp_title: *mut u16,
    dw_x: u32,
    dw_y: u32,
    dw_x_size: u32,
    dw_y_size: u32,
    dw_x_count_chars: u32,
    dw_y_count_chars: u32,
    dw_fill_attribute: u32,
    dw_flags: u32,
    w_show_window: u16,
    cb_reserved2: u16,
    lp_reserved2: *mut u8,
    h_std_input: RawHandlePtr,
    h_std_output: RawHandlePtr,
    h_std_error: RawHandlePtr,
}

#[repr(C)]
struct StartupInfoExW {
    startup_info: StartupInfoW,
    lp_attribute_list: *mut c_void,
}

#[repr(C)]
struct ProcessInformation {
    h_process: RawHandlePtr,
    h_thread: RawHandlePtr,
    dw_process_id: u32,
    dw_thread_id: u32,
}

#[link(name = "kernel32")]
extern "system" {
    fn CreatePipe(
        h_read_pipe: *mut RawHandlePtr,
        h_write_pipe: *mut RawHandlePtr,
        lp_pipe_attributes: *mut c_void,
        n_size: u32,
    ) -> i32;

    fn CreatePseudoConsole(
        size: Coord,
        h_input: RawHandlePtr,
        h_output: RawHandlePtr,
        dw_flags: u32,
        ph_pc: *mut HpCon,
    ) -> i32;

    fn ClosePseudoConsole(h_pc: HpCon);

    fn InitializeProcThreadAttributeList(
        lp_attribute_list: *mut c_void,
        dw_attribute_count: u32,
        dw_flags: u32,
        lp_size: *mut usize,
    ) -> i32;

    fn UpdateProcThreadAttribute(
        lp_attribute_list: *mut c_void,
        dw_flags: u32,
        attribute: usize,
        lp_value: *mut c_void,
        cb_size: usize,
        lp_previous_value: *mut c_void,
        lp_return_size: *mut usize,
    ) -> i32;

    fn DeleteProcThreadAttributeList(lp_attribute_list: *mut c_void);

    fn CreateProcessW(
        lp_application_name: *const u16,
        lp_command_line: *mut u16,
        lp_process_attributes: *mut c_void,
        lp_thread_attributes: *mut c_void,
        b_inherit_handles: i32,
        dw_creation_flags: u32,
        lp_environment: *mut c_void,
        lp_current_directory: *const u16,
        lp_startup_info: *mut StartupInfoExW,
        lp_process_information: *mut ProcessInformation,
    ) -> i32;

    fn DuplicateHandle(
        h_source_process_handle: RawHandlePtr,
        h_source_handle: RawHandlePtr,
        h_target_process_handle: RawHandlePtr,
        lp_target_handle: *mut RawHandlePtr,
        dw_desired_access: u32,
        b_inherit_handle: i32,
        dw_options: u32,
    ) -> i32;

    fn GetCurrentProcess() -> RawHandlePtr;
    fn WaitForSingleObject(h_handle: RawHandlePtr, dw_milliseconds: u32) -> u32;
    fn GetExitCodeProcess(h_process: RawHandlePtr, lp_exit_code: *mut u32) -> i32;
    fn TerminateProcess(h_process: RawHandlePtr, u_exit_code: u32) -> i32;
}

/// Owns the Windows ConPTY handle (`HPCON`) and closes it on drop.
pub(crate) struct PseudoConsoleGuard(isize);

unsafe impl Send for PseudoConsoleGuard {}

impl Drop for PseudoConsoleGuard {
    fn drop(&mut self) {
        if self.0 != 0 && self.0 != -1 {
            unsafe { ClosePseudoConsole(self.0 as HpCon) };
        }
    }
}

/// Owns the child process handle for waiting until exit.
pub(crate) struct ConPtyProcess(OwnedHandle);

impl ConPtyProcess {
    pub fn wait(self) -> io::Result<u32> {
        let raw = self.0.as_raw_handle() as RawHandlePtr;
        unsafe {
            WaitForSingleObject(raw, INFINITE);
        }
        let mut exit_code: u32 = 0;
        let ok = unsafe { GetExitCodeProcess(raw, &mut exit_code) };
        if ok == 0 {
            Err(io::Error::last_os_error())
        } else {
            Ok(exit_code)
        }
    }
}

/// Duplicated handle to the child process for forced termination.
pub(crate) struct ConPtyKiller(OwnedHandle);

impl ConPtyKiller {
    pub fn kill(&self) -> io::Result<()> {
        let ok = unsafe { TerminateProcess(self.0.as_raw_handle() as RawHandlePtr, 1) };
        if ok == 0 {
            Err(io::Error::last_os_error())
        } else {
            Ok(())
        }
    }
}

pub(crate) struct SpawnedConPty {
    pub reader: File,
    pub writer: File,
    pub conpty: PseudoConsoleGuard,
    pub process: ConPtyProcess,
    pub killer: ConPtyKiller,
}

struct AttrListGuard {
    _buf: Vec<usize>,
    ptr: *mut c_void,
}

impl Drop for AttrListGuard {
    fn drop(&mut self) {
        if !self.ptr.is_null() {
            unsafe { DeleteProcThreadAttributeList(self.ptr) };
        }
    }
}

fn create_pipe_pair() -> Result<(OwnedHandle, OwnedHandle), String> {
    let mut read_raw: RawHandlePtr = null_mut();
    let mut write_raw: RawHandlePtr = null_mut();
    let ok = unsafe { CreatePipe(&mut read_raw, &mut write_raw, null_mut(), 0) };
    if ok == 0 {
        return Err(format!("CreatePipe failed: {}", io::Error::last_os_error()));
    }
    let read = unsafe { OwnedHandle::from_raw_handle(read_raw as _) };
    let write = unsafe { OwnedHandle::from_raw_handle(write_raw as _) };
    Ok((read, write))
}

fn append_quoted_win_arg(arg: &str, out: &mut String) {
    if !arg.is_empty()
        && !arg
            .chars()
            .any(|c| c == ' ' || c == '\t' || c == '\n' || c == '\x0b' || c == '"')
    {
        out.push_str(arg);
        return;
    }

    out.push('"');
    let chars: Vec<char> = arg.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let mut backslashes = 0;
        while i < chars.len() && chars[i] == '\\' {
            backslashes += 1;
            i += 1;
        }
        if i == chars.len() {
            for _ in 0..(backslashes * 2) {
                out.push('\\');
            }
            break;
        } else if chars[i] == '"' {
            for _ in 0..(backslashes * 2 + 1) {
                out.push('\\');
            }
            out.push('"');
        } else {
            for _ in 0..backslashes {
                out.push('\\');
            }
            out.push(chars[i]);
        }
        i += 1;
    }
    out.push('"');
}

/// Build a properly quoted Windows command line string (`program arg1 arg2 ...`).
pub(crate) fn build_windows_cmdline(program: &str, args: &[String]) -> String {
    let mut cmd = String::new();
    append_quoted_win_arg(program, &mut cmd);
    for arg in args {
        cmd.push(' ');
        append_quoted_win_arg(arg, &mut cmd);
    }
    cmd
}

/// Spawn a child process attached to a headless Windows ConPTY (`dwFlags = 0`).
pub(crate) fn spawn(
    program: &str,
    args: &[String],
    cwd: &Path,
    cols: i16,
    rows: i16,
) -> Result<SpawnedConPty, String> {
    let (in_read, in_write) = create_pipe_pair()?;
    let (out_read, out_write) = create_pipe_pair()?;

    let mut hpc: HpCon = INVALID_HANDLE_VALUE;
    // IMPORTANT: dwFlags MUST be 0 (do NOT pass PSEUDOCONSOLE_INHERIT_CURSOR),
    // otherwise conhost blocks waiting for a terminal cursor-position reply.
    let hr = unsafe {
        CreatePseudoConsole(
            Coord { x: cols, y: rows },
            in_read.as_raw_handle() as RawHandlePtr,
            out_write.as_raw_handle() as RawHandlePtr,
            0,
            &mut hpc,
        )
    };
    if hr != 0 {
        return Err(format!("CreatePseudoConsole failed: HRESULT 0x{hr:08X}"));
    }

    // Wrap immediately so any subsequent error closes the pseudo console cleanly.
    let conpty = PseudoConsoleGuard(hpc as isize);

    // Close the child-side pipe ends now that ConPTY owns duplicates of them.
    drop(in_read);
    drop(out_write);

    let mut attr_size: usize = 0;
    unsafe {
        InitializeProcThreadAttributeList(null_mut(), 1, 0, &mut attr_size);
    }
    if attr_size == 0 {
        return Err(format!(
            "InitializeProcThreadAttributeList size query failed: {}",
            io::Error::last_os_error()
        ));
    }

    let word_len = attr_size.div_ceil(size_of::<usize>());
    let mut attr_buf = vec![0usize; word_len];
    let attr_ptr = attr_buf.as_mut_ptr() as *mut c_void;

    let init_ok = unsafe { InitializeProcThreadAttributeList(attr_ptr, 1, 0, &mut attr_size) };
    if init_ok == 0 {
        return Err(format!(
            "InitializeProcThreadAttributeList failed: {}",
            io::Error::last_os_error()
        ));
    }
    let _attr_guard = AttrListGuard {
        _buf: attr_buf,
        ptr: attr_ptr,
    };

    let upd_ok = unsafe {
        UpdateProcThreadAttribute(
            attr_ptr,
            0,
            PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE,
            hpc,
            size_of::<HpCon>(),
            null_mut(),
            null_mut(),
        )
    };
    if upd_ok == 0 {
        return Err(format!(
            "UpdateProcThreadAttribute failed: {}",
            io::Error::last_os_error()
        ));
    }

    let mut si: StartupInfoExW = unsafe { zeroed() };
    si.startup_info.cb = size_of::<StartupInfoExW>() as u32;
    si.startup_info.dw_flags = STARTF_USESTDHANDLES;
    si.startup_info.h_std_input = INVALID_HANDLE_VALUE;
    si.startup_info.h_std_output = INVALID_HANDLE_VALUE;
    si.startup_info.h_std_error = INVALID_HANDLE_VALUE;
    si.lp_attribute_list = attr_ptr;

    let cmdline_str = build_windows_cmdline(program, args);
    let mut cmdline_wide: Vec<u16> = OsStr::new(&cmdline_str)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let cwd_wide: Vec<u16> = cwd
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let mut pi: ProcessInformation = unsafe { zeroed() };
    let spawned = unsafe {
        CreateProcessW(
            null(),
            cmdline_wide.as_mut_ptr(),
            null_mut(),
            null_mut(),
            0,
            EXTENDED_STARTUPINFO_PRESENT,
            null_mut(),
            cwd_wide.as_ptr(),
            &mut si,
            &mut pi,
        )
    };
    if spawned == 0 {
        return Err(format!(
            "CreateProcessW ({program}) failed: {}",
            io::Error::last_os_error()
        ));
    }

    // Close unused primary thread handle immediately; take ownership of process handle.
    let _main_thread = unsafe { OwnedHandle::from_raw_handle(pi.h_thread as _) };
    let proc_handle = unsafe { OwnedHandle::from_raw_handle(pi.h_process as _) };

    let mut killer_raw: RawHandlePtr = null_mut();
    let dup_ok = unsafe {
        let cur = GetCurrentProcess();
        DuplicateHandle(
            cur,
            proc_handle.as_raw_handle() as RawHandlePtr,
            cur,
            &mut killer_raw,
            0,
            0,
            DUPLICATE_SAME_ACCESS,
        )
    };
    if dup_ok == 0 {
        let killer = ConPtyKiller(proc_handle);
        let _ = killer.kill();
        return Err(format!(
            "DuplicateHandle failed: {}",
            io::Error::last_os_error()
        ));
    }
    let killer = ConPtyKiller(unsafe { OwnedHandle::from_raw_handle(killer_raw as _) });

    Ok(SpawnedConPty {
        reader: File::from(out_read),
        writer: File::from(in_write),
        conpty,
        process: ConPtyProcess(proc_handle),
        killer,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_quoted_windows_cmdline() {
        let cmd = build_windows_cmdline(
            r"A:\Program Files\U3DS\Unturned.exe",
            &[
                "-batchmode".to_string(),
                "-nographics".to_string(),
                "-NoWin32Console".to_string(),
                "+LanServer/My Server".to_string(),
            ],
        );
        assert_eq!(
            cmd,
            r#""A:\Program Files\U3DS\Unturned.exe" -batchmode -nographics -NoWin32Console "+LanServer/My Server""#
        );
    }
}
