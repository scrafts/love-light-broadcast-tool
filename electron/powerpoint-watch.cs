using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

// Read-only, long-lived COM connection. No presentation is opened, activated,
// saved or closed by this monitor. Event callbacks only schedule a state read.
public static class PowerPointPositionWatcher
{
    private static DateTime refreshUntil = DateTime.MinValue;
    private static readonly Guid EventInterface = new Guid("914934C2-5A91-11CF-8700-00AA0060263B");
    private static readonly int[] Events = { 2001, 2004, 2008, 2011, 2013, 2014, 2016 };
    private static readonly Action<object> Changed = delegate(object value) { refreshUntil = DateTime.UtcNow.AddMilliseconds(300); };

    private static void Release(object value)
    {
        if (value != null && Marshal.IsComObject(value)) { try { Marshal.ReleaseComObject(value); } catch { } }
    }

    private static string ReadPosition(object app, string filePath)
    {
        object presentations = null, target = null, windows = null, window = null, view = null, slide = null, slides = null;
        bool isShow = false;
        try
        {
            presentations = ((dynamic)app).Presentations;
            int count = (int)((dynamic)presentations).Count;
            for (int index = 1; index <= count; index++)
            {
                object candidate = ((dynamic)presentations).Item(index);
                if (String.Equals((string)((dynamic)candidate).FullName, filePath, StringComparison.OrdinalIgnoreCase))
                { target = candidate; break; }
                Release(candidate);
            }
            if (target == null) return "{\"error\":\"NOT_OPEN\"}";
            slides = ((dynamic)target).Slides;
            int slideCount = (int)((dynamic)slides).Count;
            if (slideCount == 0) return "{\"currentSlide\":0,\"currentSlideId\":0,\"slideCount\":0,\"isSlideShow\":false}";
            try { window = ((dynamic)target).SlideShowWindow; } catch { }
            if (window != null)
            {
                isShow = true;
                view = ((dynamic)window).View;
                if ((int)((dynamic)view).State == 5) slide = ((dynamic)slides).Item(slideCount);
                else slide = ((dynamic)view).Slide;
            }
            else
            {
                windows = ((dynamic)target).Windows;
                if ((int)((dynamic)windows).Count == 0) return "{\"error\":\"READ_STATE\"}";
                window = ((dynamic)windows).Item(1);
                view = ((dynamic)window).View;
                slide = ((dynamic)view).Slide;
            }
            return "{\"currentSlide\":" + (int)((dynamic)slide).SlideIndex
                + ",\"currentSlideId\":" + (int)((dynamic)slide).SlideID
                + ",\"slideCount\":" + slideCount + ",\"isSlideShow\":" + (isShow ? "true" : "false") + "}";
        }
        finally
        {
            Release(slide); Release(view); Release(window); Release(windows);
            Release(slides); Release(target); Release(presentations);
        }
    }

    public static void Run(string filePath, int parentPid)
    {
        object app = null;
        string previous = "";
        DateTime lastRead = DateTime.MinValue;
        DateTime lastParentCheck = DateTime.MinValue;
        int[] attachedEvents = new int[0];
        try
        {
            while (true)
            {
                DateTime now = DateTime.UtcNow;
                if ((now - lastParentCheck).TotalSeconds >= 2)
                {
                    try { if (Process.GetProcessById(parentPid).HasExited) break; } catch { break; }
                    lastParentCheck = now;
                }
                Application.DoEvents();
                // Events are the primary trigger. A 1-second read on the same COM
                // connection also recovers from missed events and external closing.
                if (now < refreshUntil || (now - lastRead).TotalSeconds >= 1)
                {
                    string result;
                    try
                    {
                        if (app == null)
                        {
                            try { app = Marshal.GetActiveObject("PowerPoint.Application"); }
                            catch
                            {
                                if (Process.GetProcessesByName("POWERPNT").Length == 0) throw;
                                app = Activator.CreateInstance(Type.GetTypeFromProgID("PowerPoint.Application"));
                            }
                            var attached = new System.Collections.Generic.List<int>();
                            foreach (int id in Events)
                            { try { ComEventsHelper.Combine(app, EventInterface, id, Changed); attached.Add(id); } catch { } }
                            attachedEvents = attached.ToArray();
                        }
                        result = ReadPosition(app, filePath);
                    }
                    catch
                    {
                        result = "{\"error\":\"READ_STATE\"}";
                        foreach (int id in attachedEvents) { try { ComEventsHelper.Remove(app, EventInterface, id, Changed); } catch { } }
                        attachedEvents = new int[0];
                        Release(app); app = null;
                    }
                    if (result != previous) { Console.WriteLine(result); Console.Out.Flush(); previous = result; }
                    lastRead = now;
                }
                Thread.Sleep(30);
            }
        }
        finally
        {
            foreach (int id in attachedEvents) { try { ComEventsHelper.Remove(app, EventInterface, id, Changed); } catch { } }
            Release(app);
        }
    }
}
