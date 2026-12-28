using System.Text;

namespace HrPayroll.Api.Services;

/// <summary>
/// Prepares Arabic for a PDF writer that only places glyphs from left to right: each letter is swapped for the shape it
/// takes between its neighbours, and each Arabic stretch of a line is put in the order it is seen. Numbers inside it, and
/// everything in other alphabets, keep their own order.
/// </summary>
internal static class ArabicText
{
    // Letter, its first shape in Unicode's presentation forms (alone, final, initial, medial), and whether it joins on both sides.
    private static readonly Dictionary<char, (char Alone, bool Both)> Letters = new()
    {
        ['\u0621'] = ('\uFE80', false), ['\u0622'] = ('\uFE81', false), ['\u0623'] = ('\uFE83', false), ['\u0624'] = ('\uFE85', false),
        ['\u0625'] = ('\uFE87', false), ['\u0626'] = ('\uFE89', true), ['\u0627'] = ('\uFE8D', false), ['\u0628'] = ('\uFE8F', true),
        ['\u0629'] = ('\uFE93', false), ['\u062A'] = ('\uFE95', true), ['\u062B'] = ('\uFE99', true), ['\u062C'] = ('\uFE9D', true),
        ['\u062D'] = ('\uFEA1', true), ['\u062E'] = ('\uFEA5', true), ['\u062F'] = ('\uFEA9', false), ['\u0630'] = ('\uFEAB', false),
        ['\u0631'] = ('\uFEAD', false), ['\u0632'] = ('\uFEAF', false), ['\u0633'] = ('\uFEB1', true), ['\u0634'] = ('\uFEB5', true),
        ['\u0635'] = ('\uFEB9', true), ['\u0636'] = ('\uFEBD', true), ['\u0637'] = ('\uFEC1', true), ['\u0638'] = ('\uFEC5', true),
        ['\u0639'] = ('\uFEC9', true), ['\u063A'] = ('\uFECD', true), ['\u0641'] = ('\uFED1', true), ['\u0642'] = ('\uFED5', true),
        ['\u0643'] = ('\uFED9', true), ['\u0644'] = ('\uFEDD', true), ['\u0645'] = ('\uFEE1', true), ['\u0646'] = ('\uFEE5', true),
        ['\u0647'] = ('\uFEE9', true), ['\u0648'] = ('\uFEED', false), ['\u0649'] = ('\uFEEF', false), ['\u064A'] = ('\uFEF1', true),
    };

    private const char Tatweel = '\u0640';
    private const char Lam = '\u0644';

    /// <summary>Short-vowel marks. Without the font's positioning tables they would land in the wrong place, and names read without them.</summary>
    private static bool IsMark(char c) => c is >= '\u064B' and <= '\u065F' or '\u0670';

    private static bool IsDigit(char c) => c is >= '0' and <= '9' or >= '\u0660' and <= '\u0669' or >= '\u06F0' and <= '\u06F9';

    public static bool IsArabic(char c) => c is >= '\u0600' and <= '\u06FF' or >= '\uFE70' and <= '\uFEFC';

    /// <summary>The Arabic characters that can be printed: Arabic's own letters, marks, digits and punctuation.</summary>
    public static bool IsSupported(char c) => Letters.ContainsKey(c) || c == Tatweel || IsMark(c) || IsDigit(c) && c > '9'
        || c is '\u060C' or '\u061B' or '\u061F' or >= '\u066A' and <= '\u066C';

    /// <summary>Copied text sometimes holds ready-made shapes or ligatures; they are taken back to plain letters.</summary>
    public static string Unshaped(string text) => text.All(c => c is not (>= '\uFB50' and <= '\uFDFF' or >= '\uFE70' and <= '\uFEFC'))
        ? text
        : string.Concat(text.Select(c => c is >= '\uFB50' and <= '\uFDFF' or >= '\uFE70' and <= '\uFEFC' ? c.ToString().Normalize(NormalizationForm.FormKC) : c.ToString()));

    /// <summary>The line as it is to be drawn from left to right.</summary>
    public static string Visual(string text)
    {
        if (!text.Any(IsArabic)) return text;
        var plain = new string(Unshaped(text).Where(c => !IsMark(c)).ToArray());
        var result = new StringBuilder(plain.Length);
        var i = 0;
        while (i < plain.Length)
        {
            if (!IsArabic(plain[i])) { result.Append(plain[i++]); continue; }
            // The stretch runs to the last Arabic character before a letter of another alphabet.
            var end = i;
            for (var j = i + 1; j < plain.Length && !(char.IsLetter(plain[j]) && !IsArabic(plain[j])); j++)
                if (IsArabic(plain[j])) end = j;
            AppendReversed(result, Shape(plain[i..(end + 1)]));
            i = end + 1;
        }
        return result.ToString();
    }

    private static string Shape(string run)
    {
        var shaped = new StringBuilder(run.Length);
        for (var i = 0; i < run.Length; i++)
        {
            var c = run[i];
            if (!Letters.TryGetValue(c, out var letter)) { shaped.Append(c); continue; }
            var before = i > 0 && (run[i - 1] == Tatweel || Letters.TryGetValue(run[i - 1], out var previous) && previous.Both) && c != '\u0621';
            // Lam followed by an alef is written as one shape.
            var alef = c == Lam && i + 1 < run.Length ? run[i + 1] switch { '\u0622' => '\uFEF5', '\u0623' => '\uFEF7', '\u0625' => '\uFEF9', '\u0627' => '\uFEFB', _ => '\0' } : '\0';
            if (alef != '\0') { shaped.Append((char)(alef + (before ? 1 : 0))); i++; continue; }
            var after = letter.Both && i + 1 < run.Length && (run[i + 1] == Tatweel || Letters.ContainsKey(run[i + 1]) && run[i + 1] != '\u0621');
            var form = (before, after) switch { (false, false) => 0, (true, false) => 1, (false, true) => 2, _ => 3 };
            shaped.Append((char)(letter.Alone + form));
        }
        return shaped.ToString();
    }

    private static void AppendReversed(StringBuilder result, string run)
    {
        for (var end = run.Length - 1; end >= 0; end--)
        {
            if (IsDigit(run[end]))
            {
                // A number reads left to right, with its separators.
                var start = end;
                while (start > 0 && (IsDigit(run[start - 1]) || start > 1 && run[start - 1] is '.' or ',' or '/' or '-' or ':' && IsDigit(run[start - 2]))) start--;
                result.Append(run, start, end - start + 1);
                end = start;
                continue;
            }
            result.Append(run[end] switch { '(' => ')', ')' => '(', '[' => ']', ']' => '[', var other => other });
        }
    }
}
