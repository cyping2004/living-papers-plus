---
title: Living Papers Plus Demo
author:
  - name: Living Papers Plus
bibliography: refs.bib
output:
  html: true
  latex:
    convert:
      # PNG avoids Chromium's page-PDF zero-width path in Rootless Docker.
      format: png
  ast: true
  api:
    # API consumers receive the original AST; static figure extraction is
    # exercised by the PDF pipeline instead.
    figures: false
  runtime: true
transforms:
  knitr:
    import: [ggplot2, jsonlite]
    dev: png
---

# Introduction {#intro}

This demonstration cites a local BibTeX entry [@LivingPapers:2023] and exposes
an online DOI citation @doi:10.1145/3586183.3606791 when citation lookup is
available. Figure @fig:curve and equation @eqn:curve define the main result.

``` js { hide=true }
init = 8
```

``` js { hide=static }
viewof n = Inputs.range([2, 20], {step: 1, value: init, label: 'n'})
```

::: figure {#curve hide=static}
``` js
curve = Plot.plot({
  x: {label: 'x'}, y: {label: 'x²'},
  marks: [Plot.line(d3.range(0, n + 1), {x: d => d, y: d => d * d})]
})
```
| A reactive quadratic curve controlled by $n$.
:::

~~~ equation {#curve}
y = x^2
~~~

# R analysis {#r-analysis}

The following value is executed during compilation by the external Jupyter
kernel preprocessor:

``` python { exec=true }
sum(i * i for i in range(6))
```

``` r { hide=true }
m <- lm(hwy ~ displ, data = mpg)
```

``` r { bind="coef" }
toJSON(coefficients(m))
```

The fitted intercept is `js coef[1]`.

::: figure
``` r { figwidth=5 figheight=3 }
ggplot(mpg, aes(displ, hwy)) + geom_point() + geom_smooth(method = 'lm')
```
| Regression plot produced by knitr.
:::

::: .html:only
This paragraph is HTML-only.
:::

::: .latex:only
This paragraph is LaTeX-only.
:::

