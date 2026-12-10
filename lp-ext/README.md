# Living Papers extensions

`scripts/build-static-pdf.mjs` is an external PDF wrapper. It copies the demo
into a generated staging area, replaces the zero-width Observable figure with
a parameter-matched PNG snapshot, and invokes the unmodified upstream `lpub`.
The source demo remains the interactive HTML version.
