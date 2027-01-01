// The page inside a browser's window, the way Windows describes it to programs that read the screen aloud
// (UI Automation).
use crate::audio::use_com;
use crate::programs::{handle, Window};
use windows::core::{Result, BSTR};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Accessibility::*;

pub const BUTTON: i32 = 50000;
pub const LINK: i32 = 50005;
pub const TAB: i32 = 50019;
pub const TEXT: i32 = 50020;
const DOCUMENT: i32 = 50030;

/// One part of a page.
#[derive(Default)]
pub struct Part {
    pub kind: i32,
    pub name: String,
    pub class: String,
    element: Option<IUIAutomationElement>,
}
impl Part {
    #[cfg(test)]
    pub fn new(kind: i32, name: &str, class: &str) -> Part {
        Part { kind, name: name.into(), class: class.into(), element: None }
    }
    /// Presses it, also when the window is behind others. The mouse stays where it is.
    pub fn press(&self) -> bool {
        let Some(element) = &self.element else { return false };
        unsafe { element.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId).and_then(|button| button.Invoke()) }.is_ok()
    }
}

/// The page of a window with everything on it, in order.
pub struct Page {
    page: IUIAutomationElement,
    pub parts: Vec<Part>,
}
impl Page {
    /// Nothing while the browser builds it anew. The first answer is often empty too, because the browser only begins to
    /// describe its page when someone asks. `whole` adds what is usually left out, such as the texts inside a link.
    pub fn read(window: Window, whole: bool) -> Option<Page> {
        use_com();
        let read = || unsafe {
            let reader: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)?;
            let is_page = reader.CreatePropertyCondition(UIA_ControlTypePropertyId, &VARIANT::from(DOCUMENT))?;
            let page = reader.ElementFromHandle(handle(window))?.FindFirst(TreeScope_Descendants, &is_page)?;
            // All in one go, because asking for each of hundreds of parts would take seconds.
            let wanted = reader.CreateCacheRequest()?;
            for property in [UIA_ControlTypePropertyId, UIA_NamePropertyId, UIA_ClassNamePropertyId] {
                wanted.AddProperty(property)?;
            }
            if whole {
                wanted.SetTreeFilter(&reader.RawViewCondition()?)?;
            }
            let all = page.FindAllBuildCache(TreeScope_Descendants, &reader.CreateTrueCondition()?, &wanted)?;
            let mut parts = vec![];
            for i in 0..all.Length()? {
                let element = all.GetElement(i)?;
                parts.push(Part { kind: element.CachedControlType()?.0, name: element.CachedName().unwrap_or_default().display().to_string(), class: element.CachedClassName().unwrap_or_default().display().to_string(), element: Some(element) });
            }
            Ok::<_, windows::core::Error>(Page { page, parts })
        };
        let page: Result<Page> = read();
        page.ok()
    }
    /// As it is now.
    pub fn address(&self) -> String {
        unsafe { self.page.GetCurrentPropertyValue(UIA_ValueValuePropertyId) }.ok().and_then(|value| BSTR::try_from(&value).ok()).map(|text| text.display().to_string()).unwrap_or_default()
    }
}
