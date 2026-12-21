use crate::models::{
    RocketPermissionEntry, RocketPermissionGroup, RocketPermissionsDocument,
};
use regex::Regex;
use std::sync::OnceLock;

pub fn default_permissions_xml() -> String {
    r#"<?xml version="1.0" encoding="utf-8"?>
<RocketPermissions xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <DefaultGroup>default</DefaultGroup>
  <Groups>
    <Group>
      <Id>default</Id>
      <DisplayName>Guest</DisplayName>
      <Prefix />
      <Suffix />
      <Color>white</Color>
      <Members />
      <Priority>100</Priority>
      <Permissions>
        <Permission Cooldown="0">p</Permission>
        <Permission Cooldown="0">compass</Permission>
        <Permission Cooldown="0">rocket</Permission>
      </Permissions>
    </Group>
    <Group>
      <Id>vip</Id>
      <DisplayName>VIP</DisplayName>
      <Prefix>[VIP] </Prefix>
      <Suffix />
      <Color>#FF9900</Color>
      <Members />
      <ParentGroup>default</ParentGroup>
      <Priority>50</Priority>
      <Permissions>
        <Permission Cooldown="0">effect</Permission>
        <Permission Cooldown="30">heal</Permission>
      </Permissions>
    </Group>
  </Groups>
</RocketPermissions>
"#
    .to_string()
}

fn unescape_xml(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn strip_xml_comments(raw: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?s)<!--.*?-->").expect("comment regex"));
    re.replace_all(raw, "").to_string()
}

fn extract_tag_text(block: &str, tag: &str) -> String {
    let pattern = format!(r"(?is)<{tag}(?:\s+[^>]*)?>(.*?)</{tag}>");
    let re = Regex::new(&pattern).expect("tag regex");
    re.captures(block)
        .map(|c| unescape_xml(c[1].trim()))
        .unwrap_or_default()
}

fn extract_tag_text_preserve_ws(block: &str, tag: &str) -> String {
    let pattern = format!(r"(?is)<{tag}(?:\s+[^>]*)?>(.*?)</{tag}>");
    let re = Regex::new(&pattern).expect("tag regex");
    re.captures(block)
        .map(|c| unescape_xml(&c[1]))
        .unwrap_or_default()
}

pub fn parse_rocket_permissions(raw: &str) -> Result<RocketPermissionsDocument, String> {
    let clean = strip_xml_comments(raw);
    if clean.trim().is_empty() {
        return Ok(RocketPermissionsDocument {
            default_group: "default".to_string(),
            groups: Vec::new(),
            raw: raw.to_string(),
        });
    }

    if !clean.to_ascii_lowercase().contains("<rocketpermissions") {
        return Err("Invalid Permissions.config.xml: missing <RocketPermissions> root element.".to_string());
    }

    let default_group = {
        let dg = extract_tag_text(&clean, "DefaultGroup");
        if dg.is_empty() {
            "default".to_string()
        } else {
            dg
        }
    };

    static GROUP_RE: OnceLock<Regex> = OnceLock::new();
    let group_re = GROUP_RE
        .get_or_init(|| Regex::new(r"(?is)<Group\b[^>]*>(.*?)</Group>").expect("group regex"));

    static MEMBER_RE: OnceLock<Regex> = OnceLock::new();
    let member_re = MEMBER_RE
        .get_or_init(|| Regex::new(r"(?is)<Member\b[^>]*>(.*?)</Member>").expect("member regex"));

    static PERM_RE: OnceLock<Regex> = OnceLock::new();
    let perm_re = PERM_RE.get_or_init(|| {
        Regex::new(r#"(?is)<Permission\b([^>]*)>(.*?)</Permission>"#).expect("perm regex")
    });

    static COOLDOWN_RE: OnceLock<Regex> = OnceLock::new();
    let cooldown_re = COOLDOWN_RE.get_or_init(|| {
        Regex::new(r#"(?i)Cooldown\s*=\s*["'](\d+)["']"#).expect("cooldown regex")
    });

    let mut groups = Vec::new();
    for caps in group_re.captures_iter(&clean) {
        let body = &caps[1];
        let id = extract_tag_text(body, "Id");
        let display_name = extract_tag_text(body, "DisplayName");
        let prefix = extract_tag_text_preserve_ws(body, "Prefix");
        let suffix = extract_tag_text_preserve_ws(body, "Suffix");
        let color = {
            let c = extract_tag_text(body, "Color");
            if c.is_empty() {
                "white".to_string()
            } else {
                c
            }
        };
        let parent_group = extract_tag_text(body, "ParentGroup");
        let priority = extract_tag_text(body, "Priority")
            .parse::<u32>()
            .unwrap_or(100);

        let members_block = extract_tag_text_preserve_ws(body, "Members");
        let mut members = Vec::new();
        for m in member_re.captures_iter(&members_block) {
            let val = unescape_xml(m[1].trim());
            if !val.is_empty() {
                members.push(val);
            }
        }

        let perms_block = extract_tag_text_preserve_ws(body, "Permissions");
        let mut permissions = Vec::new();
        for p in perm_re.captures_iter(&perms_block) {
            let attrs = &p[1];
            let node = unescape_xml(p[2].trim());
            if node.is_empty() {
                continue;
            }
            let cooldown = cooldown_re
                .captures(attrs)
                .and_then(|c| c[1].parse::<u32>().ok())
                .unwrap_or(0);
            permissions.push(RocketPermissionEntry { node, cooldown });
        }

        groups.push(RocketPermissionGroup {
            id,
            display_name,
            prefix,
            suffix,
            color,
            parent_group,
            priority,
            members,
            permissions,
        });
    }

    Ok(RocketPermissionsDocument {
        default_group,
        groups,
        raw: raw.to_string(),
    })
}

fn push_xml_field(out: &mut Vec<String>, indent: &str, tag: &str, value: &str) {
    if value.is_empty() {
        out.push(format!("{indent}<{tag} />"));
    } else {
        out.push(format!("{indent}<{tag}>{}</{tag}>", escape_xml(value)));
    }
}

pub fn serialize_rocket_permissions(
    default_group: &str,
    groups: &[RocketPermissionGroup],
) -> String {
    let mut lines = vec![
        r#"<?xml version="1.0" encoding="utf-8"?>"#.to_string(),
        r#"<RocketPermissions xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">"#.to_string(),
    ];

    let dg = if default_group.trim().is_empty() {
        "default"
    } else {
        default_group.trim()
    };
    lines.push(format!("  <DefaultGroup>{}</DefaultGroup>", escape_xml(dg)));
    lines.push("  <Groups>".to_string());

    for g in groups {
        lines.push("    <Group>".to_string());
        push_xml_field(&mut lines, "      ", "Id", g.id.trim());
        push_xml_field(&mut lines, "      ", "DisplayName", g.display_name.trim());
        push_xml_field(&mut lines, "      ", "Prefix", &g.prefix);
        push_xml_field(&mut lines, "      ", "Suffix", &g.suffix);
        push_xml_field(
            &mut lines,
            "      ",
            "Color",
            if g.color.trim().is_empty() {
                "white"
            } else {
                g.color.trim()
            },
        );

        if g.members.is_empty() {
            lines.push("      <Members />".to_string());
        } else {
            lines.push("      <Members>".to_string());
            for m in &g.members {
                let trimmed = m.trim();
                if !trimmed.is_empty() {
                    lines.push(format!("        <Member>{}</Member>", escape_xml(trimmed)));
                }
            }
            lines.push("      </Members>".to_string());
        }

        if !g.parent_group.trim().is_empty() {
            push_xml_field(&mut lines, "      ", "ParentGroup", g.parent_group.trim());
        }

        lines.push(format!("      <Priority>{}</Priority>", g.priority));

        if g.permissions.is_empty() {
            lines.push("      <Permissions />".to_string());
        } else {
            lines.push("      <Permissions>".to_string());
            for perm in &g.permissions {
                let node = perm.node.trim();
                if !node.is_empty() {
                    lines.push(format!(
                        "        <Permission Cooldown=\"{}\">{}</Permission>",
                        perm.cooldown,
                        escape_xml(node)
                    ));
                }
            }
            lines.push("      </Permissions>".to_string());
        }

        lines.push("    </Group>".to_string());
    }

    lines.push("  </Groups>".to_string());
    lines.push("</RocketPermissions>".to_string());
    let mut out = lines.join("\n");
    out.push('\n');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrips_permissions_xml_with_self_closing_tags_and_entities() {
        let sample = r#"<?xml version="1.0" encoding="utf-8"?>
<RocketPermissions xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <!-- Comment preserved cleanly during parse -->
  <DefaultGroup>default</DefaultGroup>
  <Groups>
    <Group>
      <Id>default</Id>
      <DisplayName>Guest</DisplayName>
      <Prefix />
      <Suffix />
      <Color>white</Color>
      <Members />
      <Priority>100</Priority>
      <Permissions>
        <Permission Cooldown="0">p</Permission>
        <Permission Cooldown="30">kit.starter</Permission>
      </Permissions>
    </Group>
    <Group>
      <Id>vip</Id>
      <DisplayName>VIP &amp; Supporters</DisplayName>
      <Prefix>[VIP] </Prefix>
      <Suffix />
      <Color>#FF9900</Color>
      <Members>
        <Member>76561198011223344</Member>
      </Members>
      <ParentGroup>default</ParentGroup>
      <Priority>50</Priority>
      <Permissions>
        <Permission Cooldown="15">heal</Permission>
      </Permissions>
    </Group>
  </Groups>
</RocketPermissions>
"#;

        let parsed = parse_rocket_permissions(sample).expect("parse xml");
        assert_eq!(parsed.default_group, "default");
        assert_eq!(parsed.groups.len(), 2);
        assert_eq!(parsed.groups[0].id, "default");
        assert!(parsed.groups[0].members.is_empty());
        assert_eq!(parsed.groups[0].permissions[1].cooldown, 30);
        assert_eq!(parsed.groups[1].display_name, "VIP & Supporters");
        assert_eq!(parsed.groups[1].prefix, "[VIP] ");
        assert_eq!(parsed.groups[1].members, vec!["76561198011223344"]);
        assert_eq!(parsed.groups[1].parent_group, "default");

        let serialized = serialize_rocket_permissions(&parsed.default_group, &parsed.groups);
        let reparsed = parse_rocket_permissions(&serialized).expect("reparse xml");
        assert_eq!(reparsed.groups, parsed.groups);
        assert!(serialized.contains("<DisplayName>VIP &amp; Supporters</DisplayName>"));
        assert!(serialized.contains("<Prefix />"));
    }
}
