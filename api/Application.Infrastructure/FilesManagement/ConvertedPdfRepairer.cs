using System;
using System.Collections.Concurrent;
using System.Configuration;
using System.IO;
using System.Linq;
using Application.Core.PdfConvertor;
using Application.Infrastructure.Export;
using iTextSharp.text.pdf;
using iTextSharp.text.pdf.parser;
using Path = System.IO.Path;

namespace Application.Infrastructure.FilesManagement
{
    public static class ConvertedPdfRepairer
    {
        private static readonly string[] SpireMarkers = { "Spire.Doc", "Spire Doc", "e-iceblue" };
        private const string DefaultLibreOfficePath = @"C:\Program Files\LibreOffice\program\soffice.exe";
        private const float RenderMargin = 50f;
        private static readonly string[] SourceExtensions = { ".docx", ".doc", ".rtf" };

        private static readonly ConcurrentDictionary<string, CheckResult> Checked =
            new ConcurrentDictionary<string, CheckResult>(StringComparer.OrdinalIgnoreCase);

        private static readonly ConcurrentDictionary<string, object> Locks =
            new ConcurrentDictionary<string, object>(StringComparer.OrdinalIgnoreCase);

        public static bool RepairIfTruncated(string pdfPath)
        {
            try
            {
                if (string.IsNullOrEmpty(pdfPath) || !File.Exists(pdfPath)
                    || !string.Equals(Path.GetExtension(pdfPath), ".pdf", StringComparison.OrdinalIgnoreCase))
                {
                    return false;
                }

                pdfPath = Path.GetFullPath(pdfPath.Replace("//", "\\"));
                if (!IsSpireConversion(pdfPath))
                {
                    return false;
                }

                lock (Locks.GetOrAdd(pdfPath, _ => new object()))
                {
                    if (!IsSpireConversion(pdfPath))
                    {
                        return false;
                    }

                    var bytes = ConvertSource(pdfPath);
                    if (bytes == null || IsSpireConversion(bytes))
                    {
                        return true;
                    }

                    var tempPath = pdfPath + ".repair";
                    File.WriteAllBytes(tempPath, bytes);
                    File.Copy(tempPath, pdfPath, true);
                    File.Delete(tempPath);
                    Checked.TryRemove(pdfPath, out _);
                    return false;
                }
            }
            catch
            {
                return false;
            }
        }

        public static bool IsSpireConversion(string pdfPath)
        {
            var info = new FileInfo(pdfPath);
            var stamp = info.LastWriteTimeUtc.Ticks ^ info.Length;
            if (Checked.TryGetValue(pdfPath, out var cached) && cached.Stamp == stamp)
            {
                return cached.IsSpire;
            }

            var isSpire = IsSpireConversion(File.ReadAllBytes(pdfPath));
            Checked[pdfPath] = new CheckResult(stamp, isSpire);
            return isSpire;
        }

        public static bool IsSpireConversion(byte[] pdfBytes)
        {
            if (pdfBytes == null || pdfBytes.Length == 0)
            {
                return false;
            }

            try
            {
                var reader = new PdfReader(pdfBytes);
                try
                {
                    foreach (var key in new[] { "Producer", "Creator" })
                    {
                        if (reader.Info != null && reader.Info.TryGetValue(key, out var value)
                            && value != null && value.IndexOf("Spire", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            return true;
                        }
                    }

                    var pages = reader.NumberOfPages;
                    for (var page = Math.Max(1, pages - 1); page <= pages; page++)
                    {
                        var text = PdfTextExtractor.GetTextFromPage(reader, page);
                        if (text != null && SpireMarkers.Any(m => text.IndexOf(m, StringComparison.OrdinalIgnoreCase) >= 0))
                        {
                            return true;
                        }
                    }

                    return false;
                }
                finally
                {
                    reader.Close();
                }
            }
            catch
            {
                return false;
            }
        }

        private static byte[] ConvertSource(string pdfPath)
        {
            var source = FindSource(pdfPath);
            if (source == null)
            {
                return null;
            }

            var configuredTemp = ConfigurationManager.AppSettings["FileUploadPathTemp"];
            var tempRoot = (string.IsNullOrWhiteSpace(configuredTemp) ? Path.GetTempPath() : configuredTemp)
                .Replace("//", "\\")
                .TrimEnd('/', '\\');
            var tempName = Guid.NewGuid().ToString("N");
            var tempSource = Path.Combine(Path.GetFullPath(tempRoot), tempName + Path.GetExtension(source));
            var tempPdf = Path.Combine(Path.GetFullPath(tempRoot), tempName + ".pdf");

            try
            {
                if (IsLibreOfficeAvailable())
                {
                    File.Copy(source, tempSource, true);
                    new WordToPdfConvertor().Convert(tempSource);
                    if (File.Exists(tempPdf))
                    {
                        return File.ReadAllBytes(tempPdf);
                    }
                }

                if (string.Equals(Path.GetExtension(source), ".docx", StringComparison.OrdinalIgnoreCase))
                {
                    return new DocxToPdfRenderer(EumkExportDocumentGenerator.TryCreateUnicodeFont())
                        .Render(source, RenderMargin);
                }

                return null;
            }
            catch
            {
                return null;
            }
            finally
            {
                TryDelete(tempSource);
                TryDelete(tempPdf);
            }
        }

        private static string FindSource(string pdfPath)
        {
            var baseName = Path.GetFileNameWithoutExtension(pdfPath);
            var folders = new[]
            {
                Path.GetDirectoryName(pdfPath),
                (ConfigurationManager.AppSettings["FileUploadPathTemp"] ?? string.Empty).Replace("//", "\\")
            };

            foreach (var folder in folders)
            {
                if (string.IsNullOrWhiteSpace(folder))
                {
                    continue;
                }

                foreach (var extension in SourceExtensions)
                {
                    var candidate = Path.Combine(folder, baseName + extension);
                    if (File.Exists(candidate))
                    {
                        return candidate;
                    }
                }
            }

            return null;
        }

        private static bool IsLibreOfficeAvailable()
        {
            var path = ConfigurationManager.AppSettings["LibreOfficePath"] ?? DefaultLibreOfficePath;
            return File.Exists(path);
        }

        private static void TryDelete(string path)
        {
            try
            {
                if (File.Exists(path))
                {
                    File.Delete(path);
                }
            }
            catch
            {
            }
        }

        private sealed class CheckResult
        {
            public CheckResult(long stamp, bool isSpire)
            {
                Stamp = stamp;
                IsSpire = isSpire;
            }

            public long Stamp { get; }

            public bool IsSpire { get; }
        }
    }
}
