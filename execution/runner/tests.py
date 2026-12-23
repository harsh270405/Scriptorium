"""These run real sandbox containers, so run them where Docker is available:

    docker compose exec execution_worker python manage.py test
"""
import json
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings

from .languages import LANGUAGES, java_names
from .tasks import MAX_OUTPUT_BYTES, execute_code

SUM_PROGRAMS = {
    "python": "print(sum(map(int, input().split())))",
    "javascript": "console.log(require('fs').readFileSync(0,'utf8').trim().split(' ').reduce((a,b)=>a+ +b,0))",
    "cpp": "#include <bits/stdc++.h>\nint main(){int a,b;std::cin>>a>>b;std::println(\"{}\",a+b);}",
    "c": '#include <stdio.h>\nint main(){int a,b;scanf("%d%d",&a,&b);printf("%d\\n",a+b);}',
    "typescript": "const n: number[] = require('fs').readFileSync(0,'utf8').trim().split(' ').map(Number);\nconsole.log(n[0] + n[1]);",
    "go": 'package main\nimport "fmt"\nfunc main(){var a,b int;fmt.Scan(&a,&b);fmt.Println(a+b)}',
    "rust": 'fn main(){let s=std::io::read_to_string(std::io::stdin()).unwrap();let n:i32=s.split_whitespace().map(|x|x.parse::<i32>().unwrap()).sum();println!("{}",n);}',
    "csharp": "var n = Console.ReadLine().Split().Select(int.Parse);\nConsole.WriteLine(n.Sum());",
    "java": "public class Main{public static void main(String[] x){var s=new java.util.Scanner(System.in);System.out.println(s.nextInt()+s.nextInt());}}",
}

# Each one calls itself 200,000 times and prints that number.
DEEP_PROGRAMS = {
    "python": "import sys\nsys.setrecursionlimit(10**6)\ndef f(n): return 0 if n == 0 else 1 + f(n - 1)\nprint(f(200000))",
    "javascript": "const f = (n) => n === 0 ? 0 : 1 + f(n - 1);\nconsole.log(f(200000));",
    "cpp": "#include <iostream>\nint f(volatile int n){return n==0?0:1+f(n-1);}\nint main(){std::cout<<f(200000);}",
    "c": '#include <stdio.h>\nint f(volatile int n){return n==0?0:1+f(n-1);}\nint main(){printf("%d",f(200000));}',
    "typescript": "const f = (n: number): number => n === 0 ? 0 : 1 + f(n - 1);\nconsole.log(f(200000));",
    "go": 'package main\nimport "fmt"\nfunc f(n int) int { if n == 0 { return 0 }; return 1 + f(n-1) }\nfunc main(){fmt.Println(f(200000))}',
    "rust": 'fn f(n:u32)->u32{if n==0 {0} else {1+std::hint::black_box(f(n-1))}}\nfn main(){println!("{}",f(200000));}',
    "csharp": "int F(int n) => n == 0 ? 0 : 1 + F(n - 1);\nConsole.WriteLine(F(200000));",
    "java": "public class Main{static int f(int n){return n==0?0:1+f(n-1);}public static void main(String[] x){System.out.println(f(200000));}}",
}


class ExecuteTests(SimpleTestCase):
    def run_one(self, language, code, text=''):
        result = execute_code(language, code, [text])
        self.assertIsNone(result['problem'], result['output'])
        self.assertEqual(len(result['runs']), 1)
        return result['runs'][0]

    def test_every_language_has_programs(self):
        self.assertEqual(set(SUM_PROGRAMS), set(LANGUAGES))
        self.assertEqual(set(DEEP_PROGRAMS), set(LANGUAGES))

    def test_every_language_runs_each_input(self):
        for language, code in SUM_PROGRAMS.items():
            with self.subTest(language):
                result = execute_code(language, code, ["2 3", "10 -4"])
                self.assertIsNone(result['problem'], result['output'])
                self.assertEqual([run['output'] for run in result['runs']], ['5', '6'])
                for run in result['runs']:
                    self.assertEqual((run['errors'], run['problem']), ('', None))
                    self.assertLess(run['seconds'], 3)

    def test_every_language_allows_deep_recursion(self):
        for language, code in DEEP_PROGRAMS.items():
            with self.subTest(language):
                self.assertEqual(self.run_one(language, code)['output'], '200000')

    def test_compile_errors(self):
        for language in (name for name, config in LANGUAGES.items() if "compile" in config):
            with self.subTest(language):
                result = execute_code(language, "nonsense", [""])
                self.assertEqual((result['problem'], result['runs']), ('Compilation failed', []))
                self.assertTrue(result['output'])

    def test_typescript_reports_type_errors(self):
        result = execute_code("typescript", "const n: number = 'text';", [""])
        self.assertIn("not assignable", result["output"])

    def test_language_versions(self):
        self.assertEqual(self.run_one(
            'cpp', '#include <iostream>\nint main(){std::cout<<__cplusplus;}')['output'], '202302')
        self.assertEqual(self.run_one(
            'c', '#include <stdio.h>\nint main(){printf("%ld",__STDC_VERSION__);}')['output'], '201710')

    def test_output_keeps_leading_spaces_and_blank_lines(self):
        code = r"print('\n   *\n  ***\n\n *****  \n\n')"
        self.assertEqual(self.run_one('python', code)['output'], '\n   *\n  ***\n\n *****')

    def test_debug_output_is_separate(self):
        run = self.run_one('python', "import sys\nprint('debug', file=sys.stderr)\nprint('answer')")
        self.assertEqual((run['output'], run['errors'], run['problem']), ('answer', 'debug', None))

    def test_failing_programs_keep_their_output(self):
        run = self.run_one('python', "print('before')\nraise SystemExit(3)")
        self.assertEqual((run['output'], run['problem']), ('before', 'Exit code 3'))

    def test_crashes_are_explained(self):
        for body, problem in {
            'int *p = 0; *(volatile int *)p = 1;': 'Segmentation fault',
            'volatile int a = 7, zero = 0; return a / zero;': 'Division by zero',
            'abort();': 'Aborted',
            'for (;;) memset(malloc(1 << 20), 1, 1 << 20);': 'Memory limit (512 MB)',
        }.items():
            with self.subTest(problem):
                code = '#include <stdlib.h>\n#include <string.h>\nint main(){%s}' % body
                run = self.run_one('c', code)
                self.assertEqual((run['problem'], run['errors']), (problem, ''))

    def test_running_out_of_memory_does_not_stop_later_inputs(self):
        code = "n = int(input())\ndata = bytearray(n)\nprint(len(data))"
        runs = execute_code('python', code, [str(10 ** 9), '5'])['runs']
        self.assertEqual([run['problem'] for run in runs], ['Memory limit (512 MB)', None])
        self.assertEqual(runs[1]['output'], '5')

    def test_time_limit_stops_the_remaining_inputs(self):
        code = "print('hi', flush=True)\nwhile input() == 'loop': \n    while True: pass"
        runs = execute_code('python', code, ['x', 'loop', 'x'])['runs']
        self.assertEqual([run['problem'] for run in runs], [None, 'Time limit (8 s)'])
        self.assertEqual((runs[1]['output'], runs[1]['seconds']), ('hi', None))

    def test_unlimited_output_is_stopped(self):
        run = self.run_one('python', "while True: print('x' * 1000)")
        self.assertIn('Too much output', run['problem'])
        self.assertLessEqual(len(run['output']), MAX_OUTPUT_BYTES)

    def test_missing_input_does_not_hang(self):
        self.assertIn('EOFError', self.run_one('python', 'input()')['errors'])

    def test_large_input(self):
        run = self.run_one('python', 'print(len(input()))', '7' * 2_000_000)
        self.assertEqual(run['output'], '2000000')

    def test_java_can_use_most_of_the_memory(self):
        code = 'class Big{public static void main(String[] x){int[] a=new int[50_000_000];System.out.println(a.length);}}'
        self.assertEqual(self.run_one('java', code)['output'], '50000000')

    def test_java_with_a_package_and_other_class_names(self):
        code = '''package contest.day1;
            public class Solution { int answer() { return 42; } }
            class Driver { public static void main(String[] x) { System.out.println(new Solution().answer()); } }'''
        self.assertEqual(self.run_one('java', code)['output'], '42')

    def test_programs_have_no_rights(self):
        code = (
            "import os\n"
            "print(os.getuid())\n"
            "for path in ('/x', '/var/tmp/x', '/workspace/x', '/tmp/x'):\n"
            "    try: open(path, 'w'); print(path, 'written')\n"
            "    except OSError: print(path, 'refused')")
        self.assertEqual(self.run_one('python', code)['output'].splitlines(), [
            '65534', '/x refused', '/var/tmp/x refused', '/workspace/x refused', '/tmp/x written'])


class JavaNameTests(SimpleTestCase):
    def test_names(self):
        main = 'public static void main(String[] args) {}'
        for code, file, runs in [
            ('nonsense', 'Main', 'Main'),
            ('public class Main { %s }' % main, 'Main', 'Main'),
            ('class Pair { int a; } public final class GFG { %s }' % main, 'GFG', 'GFG'),
            ('class Pair {} class Solver { %s }' % main, 'Solver', 'Solver'),
            ('public class Solution {} class Test { %s }' % main, 'Solution', 'Test'),
            ('class Test { %s } public class Solution { %s }' % (main, main), 'Solution', 'Solution'),
            ('public class Main { public static class Node {} %s }' % main, 'Main', 'Main'),
            ('// public class Old {\n/* public class Older { */ public class New { %s }' % main, 'New', 'New'),
            ('class A { String s = "} public class B {"; char c = \'{\'; } class C { %s }' % main, 'C', 'C'),
            ('package a.b;\npublic record Point(int x) { %s }' % main, 'Point', 'a.b.Point'),
        ]:
            with self.subTest(code):
                self.assertEqual(java_names(code), {'file': file, 'main': runs})


@patch('runner.views.execute_code.delay')
class SubmitTests(SimpleTestCase):
    def post(self, data, content_type='application/json'):
        body = data if isinstance(data, str) else json.dumps(data)
        return self.client.post('/execute/', body, content_type=content_type)

    def test_accepts_a_program(self, delay):
        delay.return_value.id = 'job'
        response = self.post({'language': 'cpp', 'code': 'x', 'inputs': ['', '1']})
        self.assertEqual((response.status_code, response.json()), (202, {'task_id': 'job'}))
        delay.assert_called_once_with('cpp', 'x', ['', '1'])

    def test_refuses_anything_else(self, delay):
        job = {'language': 'cpp', 'code': 'x', 'inputs': ['']}
        for data, status in [
            ('[]', 400), ('nonsense', 400), ('"text"', 400), ('[' * 100_000, 400),
            ({**job, 'language': 'cobol'}, 400),
            ({**job, 'language': []}, 400),
            ({**job, 'code': ' '}, 400),
            ({**job, 'code': None}, 400),
            ({**job, 'inputs': None}, 400),
            ({**job, 'inputs': [1]}, 400),
            ({**job, 'inputs': []}, 400),
            ({**job, 'inputs': [''] * 11}, 400),
            ({**job, 'code': 'x' * 200_001}, 413),
            ({**job, 'inputs': ['x' * 1_000_000, 'x' * 1_000_001]}, 413),
        ]:
            with self.subTest(str(data)[:80]):
                response = self.post(data)
                self.assertEqual(response.status_code, status)
                self.assertTrue(response.json()['detail'])
        self.assertEqual(self.post(job, 'text/plain').status_code, 415)
        self.assertEqual(self.client.get('/execute/').status_code, 405)
        with override_settings(DATA_UPLOAD_MAX_MEMORY_SIZE=10):
            self.assertEqual(self.post(job).status_code, 413)
        delay.assert_not_called()


class StatusTests(SimpleTestCase):
    def test_dropped_and_failed_runs_are_explained(self):
        for state, problem in {'REVOKED': 'Not run', 'FAILURE': 'Could not run'}.items():
            meta = {'status': state, 'result': None, 'traceback': None, 'children': None}
            with self.subTest(state), patch('celery.result.AsyncResult._get_task_meta', return_value=meta):
                data = self.client.get('/results/job/').json()
                self.assertEqual((data['status'], data['result']['problem']), ('done', problem))
