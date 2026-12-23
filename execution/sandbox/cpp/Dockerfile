FROM gcc:15
# Reading this header takes most of the time it takes to build a small program,
# so it is compiled once here. The flags must match those in runner/languages.py.
RUN header=$(find /usr/local/include/c++ -path '*/bits/stdc++.h') \
    && g++ -std=gnu++23 -O2 "$header" -o "$header.gch"
