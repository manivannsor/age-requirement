import { timingSafeEqual } from "node:crypto";
import { get, put } from "@vercel/blob";

const CONFIG_PATHNAME = "config/grade-calc-config.json";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ""), "utf8");
  const bufB = Buffer.from(String(b ?? ""), "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function isValidISODate(value) {
  if (value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
}

function validateAndNormalizeConfig(raw) {
  if (!raw || typeof raw !== "object") {
    return { error: "Invalid configuration payload." };
  }

  const academicYear =
    typeof raw.academicYear === "string" ? raw.academicYear.trim() : "";
  if (!academicYear || academicYear.length > 120) {
    return { error: "Academic year must be a non-empty string." };
  }

  const openingDate =
    typeof raw.openingDate === "string" ? raw.openingDate.trim() : "";
  if (!isValidISODate(openingDate)) {
    return { error: "Invalid school opening date." };
  }

  if (!Array.isArray(raw.gradeRules)) {
    return { error: "Grade rules must be an array." };
  }

  const gradeRules = [];
  for (let i = 0; i < raw.gradeRules.length; i++) {
    const rule = raw.gradeRules[i];
    if (!rule || typeof rule !== "object") {
      return { error: `Rule #${i + 1} is invalid.` };
    }
    const grade = typeof rule.grade === "string" ? rule.grade.trim() : "";
    const start = typeof rule.start === "string" ? rule.start.trim() : "";
    const end = typeof rule.end === "string" ? rule.end.trim() : "";

    if (!grade) {
      return { error: `Rule #${i + 1} must have a grade name.` };
    }
    if (!isValidISODate(start) || !isValidISODate(end)) {
      return { error: `Rule "${grade}" has an invalid date.` };
    }
    if (start && end && start > end) {
      return {
        error: `Rule "${grade}" has a "Date from" later than "Date to".`,
      };
    }

    gradeRules.push({ grade, start, end });
  }

  return {
    config: {
      academicYear,
      openingDate,
      gradeRules,
      updatedAt: new Date().toISOString(),
    },
  };
}

function isAuthorized(username, password) {
  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const expectedPass = process.env.ADMIN_PASSWORD || "Admin@2026";
  return safeEqual(username, expectedUser) && safeEqual(password, expectedPass);
}

export default {
  async fetch(request) {
    if (request.method === "GET") {
      try {
        const result = await get(CONFIG_PATHNAME, {
          access: "private",
          useCache: false,
        });

        if (!result || result.statusCode !== 200) {
          return Response.json({ config: null }, { headers: NO_STORE_HEADERS });
        }

        const text = await new Response(result.stream).text();
        const config = JSON.parse(text);
        return Response.json({ config }, { headers: NO_STORE_HEADERS });
      } catch (err) {
        console.error("Failed to load config from Vercel Blob:", err);
        return Response.json(
          { error: "Failed to load shared configuration." },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }
    }

    if (request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json(
          { error: "Invalid JSON body." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const username = typeof body?.username === "string" ? body.username : "";
      const password = typeof body?.password === "string" ? body.password : "";

      if (!isAuthorized(username, password)) {
        return Response.json(
          { error: "Invalid username or password." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      if (body?.action === "login") {
        return Response.json({ ok: true }, { headers: NO_STORE_HEADERS });
      }

      const validated = validateAndNormalizeConfig(body?.config);
      if (validated.error) {
        return Response.json(
          { error: validated.error },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      try {
        await put(CONFIG_PATHNAME, JSON.stringify(validated.config), {
          access: "private",
          contentType: "application/json",
          allowOverwrite: true,
          addRandomSuffix: false,
        });

        return Response.json(
          { ok: true, config: validated.config },
          { headers: NO_STORE_HEADERS }
        );
      } catch (err) {
        console.error("Failed to save config to Vercel Blob:", err);
        return Response.json(
          { error: "Failed to save configuration to server." },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }
    }

    return Response.json(
      { error: "Method not allowed." },
      { status: 405, headers: { ...NO_STORE_HEADERS, Allow: "GET, POST" } }
    );
  },
};
