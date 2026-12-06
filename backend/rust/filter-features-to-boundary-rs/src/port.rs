//! The Rust port of `app/geometry/__init__.py`.
//!
//! Keeps the Python behaviour exactly, including which built-in exception a malformed input
//! raises, because callers (and `diff`) see those errors.

#![forbid(unsafe_code)]

use serde_json::{Map, Value};

type R<T> = Result<T, String>;

/// A JSON value seen as the Python object it came from. The bindings carry `-0.0`, NaN and
/// infinities as `{"$num": ..}`, floats as text as `{"$float": ..}`, big ints as `{"$int": ..}`.
enum Py<'a> {
    Num(f64, &'static str),
    Str(&'a str),
    List(&'a [Value]),
    Dict(&'a Map<String, Value>),
    None,
}

fn py(v: &Value) -> Py<'_> {
    match v {
        Value::Null => Py::None,
        Value::Bool(b) => Py::Num(f64::from(u8::from(*b)), "bool"),
        Value::Number(n) => Py::Num(
            n.as_f64().unwrap_or(f64::NAN),
            if n.is_f64() { "float" } else { "int" },
        ),
        Value::String(s) => Py::Str(s),
        Value::Array(a) => Py::List(a),
        Value::Object(o) => {
            let marker = o.iter().next().filter(|_| o.len() == 1);
            let text = marker.and_then(|(_, inner)| inner.as_str()).unwrap_or("");
            match marker.map(|(key, _)| key.as_str()) {
                Some("$num") => Py::Num(
                    match text {
                        "Infinity" => f64::INFINITY,
                        "-Infinity" => f64::NEG_INFINITY,
                        "-0" => -0.0,
                        _ => f64::NAN,
                    },
                    "float",
                ),
                Some("$float") => Py::Num(text.parse().unwrap_or(f64::NAN), "float"),
                Some("$int") => Py::Num(text.parse().unwrap_or(f64::NAN), "int"),
                _ => Py::Dict(o),
            }
        }
    }
}

fn type_name(v: &Value) -> &'static str {
    match py(v) {
        Py::Num(_, name) => name,
        Py::Str(_) => "str",
        Py::List(_) => "list",
        Py::Dict(_) => "dict",
        Py::None => "NoneType",
    }
}

fn not(v: &Value, what: &str) -> String {
    format!("TypeError: '{}' object is not {what}", type_name(v))
}

fn chars(s: &str) -> Vec<Value> {
    s.chars().map(|c| Value::String(c.to_string())).collect()
}

/// `for x in v`: lists yield items, strings their characters, dicts their keys.
fn iterate(v: &Value) -> R<Vec<Value>> {
    match py(v) {
        Py::List(a) => Ok(a.to_vec()),
        Py::Str(s) => Ok(chars(s)),
        Py::Dict(o) => Ok(o.keys().map(|k| Value::String(k.clone())).collect()),
        _ => Err(not(v, "iterable")),
    }
}

/// `v["key"]`.
fn item<'a>(v: &'a Value, key: &str) -> R<&'a Value> {
    match py(v) {
        Py::Dict(o) => o.get(key).ok_or_else(|| format!("KeyError: '{key}'")),
        Py::List(_) => Err("TypeError: list indices must be integers or slices, not str".into()),
        Py::Str(_) => Err("TypeError: string indices must be integers, not 'str'".into()),
        _ => Err(not(v, "subscriptable")),
    }
}

/// `v[index]` (negative counts from the end), or `v[:1]` when `index` is `None`.
fn index(v: &Value, index: Option<i64>) -> R<Vec<Value>> {
    let items = match (py(v), index) {
        (Py::List(a), _) => a.to_vec(),
        (Py::Str(s), _) => chars(s),
        (Py::Dict(_), Some(i)) => return Err(format!("KeyError: {i}")),
        (Py::Dict(_), None) => return Err("TypeError: unhashable type: 'slice'".into()),
        _ => return Err(not(v, "subscriptable")),
    };
    let Some(i) = index else {
        return Ok(items.into_iter().take(1).collect());
    };
    let at = if i < 0 { items.len() as i64 + i } else { i };
    match usize::try_from(at).ok().and_then(|at| items.get(at)) {
        Some(found) => Ok(vec![found.clone()]),
        None => Err(format!("IndexError: {} index out of range", type_name(v))),
    }
}

/// `v.get(key)`: only dicts have `.get`.
fn get<'a>(v: &'a Value, key: &str) -> R<Option<&'a Value>> {
    match py(v) {
        Py::Dict(o) => Ok(o.get(key)),
        _ => Err(format!(
            "AttributeError: '{}' object has no attribute 'get'",
            type_name(v)
        )),
    }
}

fn truthy(v: &Value) -> bool {
    match py(v) {
        Py::Num(x, _) => x != 0.0,
        Py::Str(s) => !s.is_empty(),
        Py::List(a) => !a.is_empty(),
        Py::Dict(o) => !o.is_empty(),
        Py::None => false,
    }
}

/// A coordinate in arithmetic: ints, floats and bools work, anything else raises.
fn num(v: &Value) -> R<f64> {
    match py(v) {
        Py::Num(x, _) => Ok(x),
        _ => Err(format!(
            "TypeError: unsupported operand type(s) for -: 'float' and '{}'",
            type_name(v)
        )),
    }
}

/// `a, b = v`.
fn pair(v: &Value) -> R<(f64, f64)> {
    match iterate(v)?.as_slice() {
        [a, b] => Ok((num(a)?, num(b)?)),
        [] | [_] => Err("ValueError: not enough values to unpack (expected 2)".into()),
        _ => Err("ValueError: too many values to unpack (expected 2)".into()),
    }
}

fn flatten_coordinates(coordinates: Option<&Value>, out: &mut Vec<(f64, f64)>) {
    let Some(Value::Array(items)) = coordinates else {
        return;
    };
    if let [first, second, ..] = items.as_slice()
        && let (Ok(lon), Ok(lat)) = (num(first), num(second))
    {
        out.push((lon, lat));
        return;
    }
    for item in items {
        flatten_coordinates(Some(item), out);
    }
}

/// `polygon_rings(feature.get("geometry", {}))`.
fn polygon_rings(feature: &Value) -> R<Vec<Value>> {
    let Some(geometry) = get(feature, "geometry")? else {
        return Ok(Vec::new());
    };
    let empty = Value::Array(Vec::new());
    let coordinates = get(geometry, "coordinates")?
        .filter(|c| truthy(c))
        .unwrap_or(&empty);
    match get(geometry, "type")?.and_then(Value::as_str) {
        Some("Polygon") => index(coordinates, None),
        Some("MultiPolygon") => {
            let mut rings = Vec::new();
            for polygon in iterate(coordinates)?.iter().filter(|p| truthy(p)) {
                rings.extend(index(polygon, Some(0))?);
            }
            Ok(rings)
        }
        _ => Ok(Vec::new()),
    }
}

/// A ring's vertices, unpacked once. A vertex that Python would fail to unpack keeps its error,
/// raised only when the loop reaches it, as in the original.
struct Ring {
    last: R<(f64, f64)>,
    vertices: Vec<R<(f64, f64)>>,
}

fn prepare(ring: &Value) -> R<Ring> {
    let last = pair(&index(ring, Some(-1))?[0]);
    let vertices = iterate(ring)?.iter().map(pair).collect();
    Ok(Ring { last, vertices })
}

fn point_in_ring_or_on_edge((lon, lat): (f64, f64), ring: &Ring) -> R<bool> {
    let mut inside = false;
    let mut start = ring.last.clone()?;
    for vertex in &ring.vertices {
        let end = vertex.clone()?;
        let ((lon1, lat1), (lon2, lat2)) = (start, end);
        // point_on_segment
        let cross = (lat - lat1) * (lon2 - lon1) - (lon - lon1) * (lat2 - lat1);
        if cross.abs() <= 1e-10
            && (lon1.min(lon2) - 1e-10..=lon1.max(lon2) + 1e-10).contains(&lon)
            && (lat1.min(lat2) - 1e-10..=lat1.max(lat2) + 1e-10).contains(&lat)
        {
            return Ok(true);
        }
        if (lat1 > lat) != (lat2 > lat)
            && lon <= (lon2 - lon1) * (lat - lat1) / (lat2 - lat1) + lon1
        {
            inside = !inside;
        }
        start = end;
    }
    Ok(inside)
}

/// `feature.get("geometry", {}).get("coordinates")`.
fn coordinates(feature: &Value) -> R<Option<&Value>> {
    match get(feature, "geometry")? {
        Some(geometry) => get(geometry, "coordinates"),
        None => Ok(None),
    }
}

/// Port of `filter_features_to_boundary` (`app/geometry/__init__.py:17`).
pub fn filter_features_to_boundary(geojson: Value, boundary: Value) -> Result<Value, String> {
    let mut rings = Vec::new();
    for feature in iterate(item(&boundary, "features")?)? {
        rings.extend(polygon_rings(&feature)?);
    }
    if rings.is_empty() {
        return Ok(geojson);
    }
    let rings: Vec<R<Ring>> = rings.iter().map(prepare).collect();
    let mut kept = Vec::new();
    'features: for feature in iterate(item(&geojson, "features")?)? {
        let mut points = Vec::new();
        flatten_coordinates(coordinates(&feature)?, &mut points);
        for point in points {
            for ring in &rings {
                if point_in_ring_or_on_edge(point, ring.as_ref().map_err(Clone::clone)?)? {
                    kept.push(feature);
                    continue 'features;
                }
            }
        }
    }
    Ok(serde_json::json!({"type": "FeatureCollection", "features": kept}))
}
