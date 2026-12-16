import type { BotRole } from '../types/workspace';

export interface BotResponse {
  mode: 'offline' | 'online';
  explanation: string;
  code: string;
}

function normalizeLang(lang: string): string {
  const l = lang.toLowerCase();
  if (l === 'c++') return 'cpp';
  if (l === 'js') return 'javascript';
  if (l === 'py') return 'python';
  return l || 'c';
}

function explainCodeOffline(code: string, lang: string): BotResponse {
  const lines = code.split('\n');
  const nonEmpty = lines.filter((l) => l.trim().length > 0).length;
  const includes = lines.filter((l) => /^\s*(#include|import|from)\b/.test(l.trim()));
  const funcs = lines.filter((l) =>
    /^\s*((int|void|double|float|char|bool|auto)\s+\w+\s*\(|def\s+\w+\s*\(|function\s+\w+\s*\()/.test(
      l
    )
  );
  const loops = lines.filter((l) => /\b(for|while)\s*(\(|.*:)/.test(l)).length;
  const conditionals = lines.filter((l) => /\b(if|else\s+if|elif|switch)\b/.test(l)).length;

  const summaryParts = [
    `Offline Code Bot analyzed ${nonEmpty} active lines of ${lang.toUpperCase()}.`,
    includes.length ? `Dependencies/headers: ${includes.map((s) => s.trim()).join(', ')}.` : '',
    funcs.length ? `Functions detected: ${funcs.map((f) => f.trim().split('{')[0]).join('; ')}.` : '',
    `Control flow: ${loops} loop(s) and ${conditionals} conditional branch(es).`,
  ].filter(Boolean);

  const commented = lines
    .map((line, i) => {
      const trimmed = line.trim();
      if (i === 0 && !trimmed.startsWith('//') && !trimmed.startsWith('#')) {
        const prefix = lang === 'python' || lang === 'sql' ? '#' : '//';
        return `${prefix} Reviewed by Offline Explainer Bot\n${line}`;
      }
      return line;
    })
    .join('\n');

  return {
    mode: 'offline',
    explanation: summaryParts.join(' '),
    code: commented,
  };
}

function debugCodeOffline(
  code: string,
  lang: string,
  compilerError: string
): BotResponse {
  const l = normalizeLang(lang);
  let fixed = code;
  const notes: string[] = [];

  if (l === 'c') {
    if (/\bprintf\s*\(|\bscanf\s*\(/.test(fixed) && !/#include\s*<stdio\.h>/.test(fixed)) {
      fixed = `#include <stdio.h>\n${fixed}`;
      notes.push('Added missing #include <stdio.h>.');
    }
    if (/\bmalloc\s*\(|\bfree\s*\(/.test(fixed) && !/#include\s*<stdlib\.h>/.test(fixed)) {
      fixed = `#include <stdlib.h>\n${fixed}`;
      notes.push('Added missing #include <stdlib.h>.');
    }
    if (/\bstrlen\s*\(|\bstrcpy\s*\(|\bstrcmp\s*\(/.test(fixed) && !/#include\s*<string\.h>/.test(fixed)) {
      fixed = `#include <string.h>\n${fixed}`;
      notes.push('Added missing #include <string.h>.');
    }
  }

  if (l === 'cpp') {
    if (/\bcout\b|\bcin\b/.test(fixed) && !/#include\s*<iostream>/.test(fixed)) {
      fixed = `#include <iostream>\nusing namespace std;\n${fixed}`;
      notes.push('Added missing #include <iostream> and std namespace.');
    }
    if (/\bvector\s*</.test(fixed) && !/#include\s*<vector>/.test(fixed)) {
      fixed = `#include <vector>\n${fixed}`;
      notes.push('Added missing #include <vector>.');
    }
  }

  if (l === 'c' || l === 'cpp' || l === 'javascript' || l === 'java') {
    const fixedLines = fixed.split('\n').map((line) => {
      const t = line.trim();
      if (
        t &&
        !t.startsWith('#') &&
        !t.startsWith('//') &&
        !t.startsWith('/*') &&
        !t.endsWith(';') &&
        !t.endsWith('{') &&
        !t.endsWith('}') &&
        !t.endsWith(':') &&
        !/^(if|else|for|while|switch|do)\b/.test(t) &&
        /\b(return\b|printf\b|scanf\b|cout\b|cin\b|console\.log\b|=)/.test(t)
      ) {
        notes.push(`Added missing semicolon on "${t}".`);
        return `${line};`;
      }
      return line;
    });
    fixed = fixedLines.join('\n');

    const openBraces = (fixed.match(/\{/g) || []).length;
    const closeBraces = (fixed.match(/\}/g) || []).length;
    if (openBraces > closeBraces) {
      fixed += '\n' + '}'.repeat(openBraces - closeBraces);
      notes.push(`Closed ${openBraces - closeBraces} missing brace(s).`);
    }
  }

  if (l === 'python') {
    const fixedLines = fixed.split('\n').map((line) => {
      const t = line.trim();
      if (/^(def |if |elif |else$|for |while )/.test(t) && !t.endsWith(':')) {
        notes.push(`Added missing colon on "${t}".`);
        return `${line}:`;
      }
      return line;
    });
    fixed = fixedLines.join('\n');
  }

  if (notes.length === 0) {
    notes.push(
      compilerError
        ? `Inspected compiler output (${compilerError.split('\n')[0]}). No automatic syntax patch matched; review variable types and line numbers in the GDB console.`
        : 'No common syntax issues detected. Code structure looks valid.'
    );
  }

  return {
    mode: 'offline',
    explanation: notes.join(' '),
    code: fixed,
  };
}

export function runOfflineCodeBot(params: {
  prompt: string;
  botRole: BotRole;
  language: string;
  currentCode: string;
  compilerError?: string;
}): BotResponse {
  const lang = normalizeLang(params.language);
  const q = params.prompt.toLowerCase();

  if (params.botRole === 'explainer' && params.currentCode.trim()) {
    return explainCodeOffline(params.currentCode, lang);
  }

  if (params.botRole === 'debugger' && params.currentCode.trim()) {
    return debugCodeOffline(params.currentCode, lang, params.compilerError || '');
  }

  // Algorithm & template patterns offline
  if (/sort|bubble|quicksort|merge/.test(q)) {
    if (lang === 'c') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a C bubble sort example ready for GCC & GDB.',
        code: `#include <stdio.h>\n\nvoid bubble_sort(int arr[], int n) {\n    for (int i = 0; i < n - 1; i++) {\n        for (int j = 0; j < n - i - 1; j++) {\n            if (arr[j] > arr[j + 1]) {\n                int tmp = arr[j];\n                arr[j] = arr[j + 1];\n                arr[j + 1] = tmp;\n            }\n        }\n    }\n}\n\nint main(void) {\n    int nums[] = {42, 17, 8, 99, 23};\n    int n = sizeof(nums) / sizeof(nums[0]);\n    bubble_sort(nums, n);\n    for (int i = 0; i < n; i++) printf("%d ", nums[i]);\n    printf("\\n");\n    return 0;\n}`,
      };
    }
    if (lang === 'cpp') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a C++ sorting program using std::sort and std::vector.',
        code: `#include <algorithm>\n#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    vector<int> nums = {42, 17, 8, 99, 23};\n    sort(nums.begin(), nums.end());\n    for (int v : nums) cout << v << " ";\n    cout << endl;\n    return 0;\n}`,
      };
    }
    if (lang === 'python') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a Python sorting function.',
        code: `def bubble_sort(values):\n    arr = list(values)\n    for i in range(len(arr) - 1):\n        for j in range(len(arr) - i - 1):\n            if arr[j] > arr[j + 1]:\n                arr[j], arr[j + 1] = arr[j + 1], arr[j]\n    return arr\n\nprint(bubble_sort([42, 17, 8, 99, 23]))`,
      };
    }
  }

  if (/linked\s*list|node|stack|queue/.test(q)) {
    if (lang === 'c') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a singly linked list in C with insertion and traversal.',
        code: `#include <stdio.h>\n#include <stdlib.h>\n\ntypedef struct Node {\n    int value;\n    struct Node *next;\n} Node;\n\nNode *push_front(Node *head, int value) {\n    Node *node = (Node *)malloc(sizeof(Node));\n    node->value = value;\n    node->next = head;\n    return node;\n}\n\nint main(void) {\n    Node *head = NULL;\n    head = push_front(head, 30);\n    head = push_front(head, 20);\n    head = push_front(head, 10);\n    for (Node *cur = head; cur != NULL; cur = cur->next) {\n        printf("%d -> ", cur->value);\n    }\n    printf("NULL\\n");\n    return 0;\n}`,
      };
    }
    if (lang === 'cpp') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a C++ linked list example.',
        code: `#include <iostream>\nusing namespace std;\n\nstruct Node {\n    int value;\n    Node* next;\n    Node(int v, Node* n = nullptr) : value(v), next(n) {}\n};\n\nint main() {\n    Node* head = new Node(10, new Node(20, new Node(30)));\n    for (Node* cur = head; cur != nullptr; cur = cur->next) {\n        cout << cur->value << " -> ";\n    }\n    cout << "nullptr" << endl;\n    return 0;\n}`,
      };
    }
  }

  if (/fibonacci|prime|factorial|calc|calculator|loop|array/.test(q)) {
    if (lang === 'c') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a C program computing Fibonacci terms.',
        code: `#include <stdio.h>\n\nint main(void) {\n    int n = 10, a = 0, b = 1;\n    printf("Fibonacci (%d terms): ", n);\n    for (int i = 0; i < n; i++) {\n        printf("%d ", a);\n        int next = a + b;\n        a = b;\n        b = next;\n    }\n    printf("\\n");\n    return 0;\n}`,
      };
    }
    if (lang === 'cpp') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a C++ Fibonacci generator.',
        code: `#include <iostream>\nusing namespace std;\n\nint main() {\n    int n = 10, a = 0, b = 1;\n    for (int i = 0; i < n; i++) {\n        cout << a << " ";\n        int next = a + b;\n        a = b;\n        b = next;\n    }\n    cout << endl;\n    return 0;\n}`,
      };
    }
    if (lang === 'python') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a Python Fibonacci sequence generator.',
        code: `def fibonacci(n):\n    a, b = 0, 1\n    result = []\n    for _ in range(n):\n        result.append(a)\n        a, b = b, a + b\n    return result\n\nprint(fibonacci(10))`,
      };
    }
    if (lang === 'javascript') {
      return {
        mode: 'offline',
        explanation: 'Offline Bot generated a JavaScript Fibonacci sequence.',
        code: `function fibonacci(n) {\n  const out = [];\n  let a = 0, b = 1;\n  for (let i = 0; i < n; i++) {\n    out.push(a);\n    [a, b] = [b, a + b];\n  }\n  return out;\n}\n\nconsole.log(fibonacci(10));`,
      };
    }
  }

  // Language-default runnable starter generated offline
  const taskTitle = params.prompt.trim() || 'Student Workspace Program';
  const templates: Record<string, string> = {
    c: `#include <stdio.h>\n\n// Offline Bot: ${taskTitle}\nint main(void) {\n    printf("Running: %s\\n", "${taskTitle.replace(/"/g, "'")}");\n    for (int i = 1; i <= 5; i++) {\n        printf("Step %d\\n", i);\n    }\n    return 0;\n}`,
    cpp: `#include <iostream>\nusing namespace std;\n\n// Offline Bot: ${taskTitle}\nint main() {\n    cout << "Running: ${taskTitle.replace(/"/g, "'")}" << endl;\n    for (int i = 1; i <= 5; i++) {\n        cout << "Step " << i << endl;\n    }\n    return 0;\n}`,
    python: `# Offline Bot: ${taskTitle}\ndef main():\n    print("Running: ${taskTitle.replace(/"/g, "'")}")\n    for i in range(1, 6):\n        print(f"Step {i}")\n\nif __name__ == "__main__":\n    main()`,
    javascript: `// Offline Bot: ${taskTitle}\nfunction main() {\n  console.log("Running: ${taskTitle.replace(/"/g, "'")}");\n  for (let i = 1; i <= 5; i++) {\n    console.log("Step", i);\n  }\n}\n\nmain();`,
    html: `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>${taskTitle.replace(/</g, '&lt;')}</title>\n  <style>\n    body { font-family: system-ui, sans-serif; padding: 2rem; background: #f8fafc; color: #0f172a; }\n    .card { max-width: 560px; margin: 0 auto; background: #fff; padding: 1.5rem; border-radius: 14px; border: 1px solid #e2e8f0; }\n  </style>\n</head>\n<body>\n  <main class="card">\n    <h1>${taskTitle.replace(/</g, '&lt;')}</h1>\n    <p>Generated offline by File Code Manager Code Bot.</p>\n  </main>\n</body>\n</html>`,
    sql: `-- Offline Bot: ${taskTitle}\nCREATE TABLE students (\n  id INTEGER PRIMARY KEY,\n  full_name TEXT NOT NULL,\n  course TEXT NOT NULL\n);\n\nSELECT id, full_name, course FROM students ORDER BY id;`,
  };

  return {
    mode: 'offline',
    explanation: `Offline Code Bot generated a runnable ${lang.toUpperCase()} starter for “${taskTitle}”.`,
    code: templates[lang] || templates.javascript,
  };
}
