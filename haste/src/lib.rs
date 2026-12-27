//! Lets a thread ask macOS for the speed of work that somebody waits for.
//!
//! macOS shares its fast cores out by what a thread asks for, and one that asks for
//! nothing may get next to none on a busy computer: of four cores, four such threads
//! got a third of one. Only a thread can ask, and only for itself. It takes the lowest
//! place among those that ask, so that a page and what draws it go first.
//!
//! On other systems nothing happens.

use std::cell::Cell;
use std::ffi::c_void;
use std::marker::PhantomData;

thread_local! {
    static ASKS: Cell<bool> = const { Cell::new(false) };
}

#[cfg(target_os = "macos")]
mod system {
    use std::ffi::{c_int, c_uint};

    /// `QOS_CLASS_USER_INITIATED` and `QOS_CLASS_DEFAULT` of `sys/qos.h`.
    const AWAITED: c_uint = 0x19;
    const USUAL: c_uint = 0x15;
    /// The lowest place within a class (`QOS_MIN_RELATIVE_PRIORITY`).
    const LAST: c_int = -15;

    #[allow(unsafe_code)]
    unsafe extern "C" {
        fn pthread_set_qos_class_self_np(class: c_uint, place: c_int) -> c_int;
    }

    /// A thread that may not ask goes on as it was.
    pub fn ask(is_awaited: bool) {
        let (class, place) = if is_awaited {
            (AWAITED, LAST)
        } else {
            (USUAL, 0)
        };
        // SAFETY: It takes two numbers and changes only the thread that calls it.
        #[allow(unsafe_code)]
        let _ = unsafe { pthread_set_qos_class_self_np(class, place) };
    }
}

#[cfg(not(target_os = "macos"))]
mod system {
    pub fn ask(_is_awaited: bool) {}
}

/// While it is there, its thread asks for speed.
#[must_use]
pub struct Haste {
    /// It belongs to its thread.
    own: PhantomData<*const ()>,
}

impl Haste {
    pub fn begin() -> Self {
        ASKS.set(true);
        system::ask(true);
        Self { own: PhantomData }
    }
}

impl Drop for Haste {
    fn drop(&mut self) {
        ASKS.set(false);
        system::ask(false);
    }
}

/// Whether this thread asks for speed. The threads it starts have to ask for themselves.
#[must_use]
pub fn is_asking() -> bool {
    ASKS.get()
}

/// Node calls this in each thread that loads the library. That thread asks from then on until it ends.
#[allow(unsafe_code)]
#[unsafe(no_mangle)]
pub extern "C" fn napi_register_module_v1(_env: *mut c_void, exports: *mut c_void) -> *mut c_void {
    std::mem::forget(Haste::begin());
    exports
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_thread_asks_for_itself_and_only_for_as_long_as_it_says() {
        assert!(!is_asking());
        let haste = Haste::begin();
        assert!(is_asking());
        let other = std::thread::spawn(is_asking).join().unwrap();
        assert!(!other);
        drop(haste);
        assert!(!is_asking());
    }
}
