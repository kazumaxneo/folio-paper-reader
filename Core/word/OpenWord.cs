using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

// A user-clicked, local operation. Never edits a document, installs a Startup
// file, changes macro policy, or accepts a template path from the caller.
public static class OpenWord {
    public static bool Load(dynamic word, string template) {
        foreach (dynamic item in word.AddIns) {
            var file = Path.Combine((string)item.Path, (string)item.Name);
            if (String.Equals(file, template, StringComparison.OrdinalIgnoreCase)) {
                if (!item.Installed) item.Installed = true;
                return (bool)item.Installed;
            }
        }
        dynamic loaded = word.AddIns.Add(template, true);
        return (bool)loaded.Installed;
    }

    [STAThread] public static int Main() {
        try {
            var dir = AppDomain.CurrentDomain.BaseDirectory;
            string path = Path.GetFullPath(Path.Combine(dir, "..", "..", "Word連携", "PaperRadar.dotm"));
            if (!File.Exists(path)) return 2;
            using (var sha = SHA256.Create())
            using (var stream = File.OpenRead(path)) {
                var digest = BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "");
                if (digest != TemplateDigest.Expected) return 2;
                var type = Type.GetTypeFromProgID("Word.Application");
                if (type == null) return 3;
                dynamic word;
                try { word = Marshal.GetActiveObject("Word.Application"); }
                catch (COMException) { word = Activator.CreateInstance(type); }
                word.Visible = true;
                if (word.Documents.Count == 0) word.Documents.Add();
                if (!Load(word, path)) return 4;
            }
            return 0;
        } catch { return 4; }
    }
}
