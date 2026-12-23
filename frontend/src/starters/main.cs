var data = Console.In.ReadToEnd()
    .Split((char[])null, StringSplitOptions.RemoveEmptyEntries)
    .Select(long.Parse)
    .ToArray();
var n = data.Length > 0 ? (int)data[0] : 0;
var a = data.Skip(1).Take(n).ToArray();

Console.WriteLine(a.Sum());
