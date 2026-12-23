#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n = 0;
    cin >> n;
    vector<long long> a(n);
    for (auto &x : a) cin >> x;

    cout << accumulate(a.begin(), a.end(), 0LL) << '\n';
}
