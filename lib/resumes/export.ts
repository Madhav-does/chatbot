import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ResumeContent } from "@/lib/types/domain";

export async function generateResumeDocx(
  title: string,
  content: ResumeContent
): Promise<Buffer> {
  const children: Paragraph[] = [];

  children.push(
    new Paragraph({
      text: content.full_name || title,
      heading: HeadingLevel.TITLE,
    })
  );

  const contactParts = [
    content.location,
    content.phone,
    content.email,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: contactParts.join("  |  "), size: 20 })],
        spacing: { after: 160 },
      })
    );
  }

  if (content.headline) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: content.headline, bold: true, size: 22 })],
        spacing: { after: 160 },
      })
    );
  }

  if (content.summary) {
    children.push(new Paragraph({ text: "SUMMARY", heading: HeadingLevel.HEADING_2 }));
    children.push(
      new Paragraph({ text: content.summary, spacing: { after: 160 } })
    );
  }

  if (content.skills.length > 0) {
    children.push(new Paragraph({ text: "SKILLS", heading: HeadingLevel.HEADING_2 }));
    children.push(
      new Paragraph({ text: content.skills.join(", "), spacing: { after: 160 } })
    );
  }

  if (content.education.length > 0) {
    children.push(new Paragraph({ text: "EDUCATION", heading: HeadingLevel.HEADING_2 }));
    for (const edu of content.education) {
      const line = `${edu.degree}${edu.field_of_study ? ` (${edu.field_of_study})` : ""} — ${edu.institution}${edu.year ? ` (${edu.year})` : ""}${edu.grade ? ` · ${edu.grade}` : ""}`;
      children.push(new Paragraph({ text: line, bullet: { level: 0 } }));
    }
  }

  if (content.experiences.length > 0) {
    children.push(
      new Paragraph({
        text: "INTERNSHIPS & EXPERIENCE",
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 140 },
      })
    );
    for (const exp of content.experiences) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${exp.title} — ${exp.organization}${exp.duration ? ` (${exp.duration})` : ""}`,
              bold: true,
            }),
          ],
          spacing: { before: 80 },
        })
      );
      for (const b of exp.bullets) {
        children.push(new Paragraph({ text: b, bullet: { level: 0 } }));
      }
    }
  }

  if (content.projects.length > 0) {
    children.push(
      new Paragraph({
        text: "PROJECTS",
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 140 },
      })
    );
    for (const proj of content.projects) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${proj.title}${proj.tech_stack.length > 0 ? ` [${proj.tech_stack.join(", ")}]` : ""}`,
              bold: true,
            }),
          ],
          spacing: { before: 80 },
        })
      );
      for (const b of proj.bullets) {
        children.push(new Paragraph({ text: b, bullet: { level: 0 } }));
      }
    }
  }

  if (content.certifications.length > 0) {
    children.push(
      new Paragraph({
        text: "CERTIFICATIONS",
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 140 },
      })
    );
    for (const c of content.certifications) {
      children.push(new Paragraph({ text: c, bullet: { level: 0 } }));
    }
  }

  if (content.languages.length > 0) {
    children.push(
      new Paragraph({
        text: "LANGUAGES",
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 140 },
      })
    );
    children.push(new Paragraph({ text: content.languages.join(", ") }));
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

function sanitizePdfText(text: string): string {
  // Standard PDF fonts (Helvetica) support WinAnsi; replace unsupported characters safely
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = sanitizePdfText(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if ((current + " " + w).trim().length > maxChars) {
      if (current) lines.push(current);
      current = w;
    } else {
      current = current ? `${current} ${w}` : w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateResumePdf(
  title: string,
  content: ResumeContent
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const margin = 48;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawTextLines = (
    lines: string[],
    font: typeof regularFont,
    size: number,
    color = rgb(0.1, 0.12, 0.16),
    indent = 0
  ) => {
    for (const line of lines) {
      ensureSpace(size + 5);
      page.drawText(line, { x: margin + indent, y, size, font, color });
      y -= size + 4.5;
    }
  };

  const drawSectionHeading = (heading: string) => {
    y -= 6;
    ensureSpace(24);
    page.drawText(heading, {
      x: margin,
      y,
      size: 11,
      font: boldFont,
      color: rgb(0.06, 0.46, 0.43),
    });
    y -= 15;
  };

  drawTextLines([sanitizePdfText(content.full_name || title)], boldFont, 18);
  const contact = [content.location, content.phone, content.email]
    .filter(Boolean)
    .join(" | ");
  if (contact) {
    drawTextLines(wrapLine(contact, 88), regularFont, 9.5, rgb(0.32, 0.36, 0.42));
  }
  if (content.headline) {
    drawTextLines(wrapLine(content.headline, 82), boldFont, 10.5);
  }

  if (content.summary) {
    drawSectionHeading("SUMMARY");
    drawTextLines(wrapLine(content.summary, 88), regularFont, 10);
  }

  if (content.skills.length > 0) {
    drawSectionHeading("SKILLS");
    drawTextLines(wrapLine(content.skills.join(", "), 88), regularFont, 10);
  }

  if (content.education.length > 0) {
    drawSectionHeading("EDUCATION");
    for (const edu of content.education) {
      const line = `• ${edu.degree}${edu.field_of_study ? ` (${edu.field_of_study})` : ""} - ${edu.institution}${edu.year ? ` (${edu.year})` : ""}${edu.grade ? `, ${edu.grade}` : ""}`;
      drawTextLines(wrapLine(line, 86), regularFont, 10, rgb(0.1, 0.12, 0.16), 4);
    }
  }

  if (content.experiences.length > 0) {
    drawSectionHeading("INTERNSHIPS & EXPERIENCE");
    for (const exp of content.experiences) {
      drawTextLines(
        wrapLine(
          `${exp.title} - ${exp.organization}${exp.duration ? ` (${exp.duration})` : ""}`,
          84
        ),
        boldFont,
        10
      );
      for (const b of exp.bullets) {
        drawTextLines(wrapLine(`• ${b}`, 82), regularFont, 9.5, rgb(0.15, 0.18, 0.22), 8);
      }
      y -= 3;
    }
  }

  if (content.projects.length > 0) {
    drawSectionHeading("PROJECTS");
    for (const proj of content.projects) {
      drawTextLines(
        wrapLine(
          `${proj.title}${proj.tech_stack.length > 0 ? ` [${proj.tech_stack.join(", ")}]` : ""}`,
          84
        ),
        boldFont,
        10
      );
      for (const b of proj.bullets) {
        drawTextLines(wrapLine(`• ${b}`, 82), regularFont, 9.5, rgb(0.15, 0.18, 0.22), 8);
      }
      y -= 3;
    }
  }

  if (content.certifications.length > 0) {
    drawSectionHeading("CERTIFICATIONS");
    for (const c of content.certifications) {
      drawTextLines(wrapLine(`• ${c}`, 86), regularFont, 9.5, rgb(0.15, 0.18, 0.22), 4);
    }
  }

  if (content.languages.length > 0) {
    drawSectionHeading("LANGUAGES");
    drawTextLines(wrapLine(content.languages.join(", "), 88), regularFont, 10);
  }

  return pdfDoc.save();
}
